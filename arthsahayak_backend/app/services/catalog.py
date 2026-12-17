"""Safer-gig suggestions and "Before you buy" picks, from small curated JSON catalogues.

No network and no model: fast, deterministic and safe for a live demo. When the env
var `LIVE_DEALS` is on, `before_you_buy` also tries the live retailer search
(`deal_service`) and puts verified cheaper listings first.
"""
from __future__ import annotations

import json
import re
from datetime import date
from pathlib import Path
from urllib.parse import quote, quote_plus

from app.services import price_intel

DATA_DIR = Path(__file__).resolve().parents[2] / "data"
LUNCH_RUPEES = 160  # one canteen thali: 4000 / 160 = 25 lunches
_STOP = {"the", "and", "for", "with", "new", "buy", "best", "pro", "max", "plus", "from", "your", "you", "are", "our",
         # words every scam message has; they say nothing about which gig is relevant
         "work", "home", "part", "time", "online", "earn", "job", "per", "day", "daily", "join", "pay", "fee",
         "register", "registration", "telegram", "whatsapp", "seats", "left", "hello", "now"}


def _load(name: str):
    return json.loads((DATA_DIR / name).read_text(encoding="utf-8"))


GIGS: list[dict] = _load("gigs.json")
PRODUCTS: list[dict] = _load("products.json")
PERKS: dict[str, list[str]] = _load("perks.json")


_SYNONYMS = {"headphone": "earphone", "headset": "earphone", "airpod": "earbud", "bud": "earbud", "mobile": "phone",
             "smartphone": "phone", "notebook": "laptop", "sneaker": "shoe", "trainer": "shoe"}


def _tokens(text: str) -> set[str]:
    out = set()
    for w in re.findall(r"[a-z0-9]+", (text or "").lower()):
        if len(w) < 3 or w in _STOP or w.isdigit():
            continue
        w = w[:-1] if len(w) > 3 and w.endswith("s") else w  # videos -> video
        out.add(_SYNONYMS.get(w, w))
    return out


_GIG_TOKENS = [_tokens(g["tags"] + " " + g["title"]) for g in GIGS]
_CATEGORY_TOKENS: dict[str, set[str]] = {}
for _p in PRODUCTS:
    _CATEGORY_TOKENS.setdefault(_p["category"], set()).update(_tokens(f"{_p['name']} {_p['category']} {_p['tags']}"))


def safer_gigs(message: str, k: int = 3) -> list[dict]:
    """The k catalogue gigs whose tags overlap the message most (ties keep catalogue order)."""
    words = _tokens(message)
    ranked = sorted(range(len(GIGS)), key=lambda i: (-len(words & _GIG_TOKENS[i]), i))
    return [
        {"title": GIGS[i]["title"], "pay": GIGS[i]["pay"], "url": GIGS[i]["url"], "why": GIGS[i].get("why", "")}
        for i in ranked[:k]
    ]


def rupees(n: float) -> str:
    """Indian digit grouping: 100000 -> ₹1,00,000."""
    s = str(int(round(n)))
    if len(s) <= 3:
        return "₹" + s
    head, tail = s[:-3], s[-3:]
    parts: list[str] = []
    while len(head) > 2:
        parts.insert(0, head[-2:])
        head = head[:-2]
    if head:
        parts.insert(0, head)
    return "₹" + ",".join(parts) + "," + tail


def detect_category(product: str) -> str | None:
    words = _tokens(product)
    best, best_n = None, 0
    for category, tokens in _CATEGORY_TOKENS.items():
        n = len(words & tokens)
        if n > best_n:
            best, best_n = category, n
    return best


def catalogue_picks(product: str, price: float, k: int = 3, label: str = "option") -> tuple[str | None, list[dict]]:
    """Cheaper catalogue items in the same category. `price` is what picks are compared with (see `before_you_buy`)."""
    category = detect_category(product)
    if not category:
        return None, []
    cheaper = [p for p in PRODUCTS if p["category"] == category and p["price"] <= price * 0.95]  # skip token savings
    cheaper.sort(key=lambda p: -p["price"])  # closest to what they wanted first
    picks = []
    for p in cheaper[:k]:
        save = price - p["price"]
        picks.append({
            "name": p["name"], "price": p["price"], "url": p.get("url", ""),
            "why": f"{round(100 * save / price)}% cheaper than the {rupees(price)} {label}",
        })
    return category, picks


def _budget_phrase(price: float, budget: float) -> str:
    ratio = price / budget
    return f"{ratio:.0f}× your {rupees(budget)} budget" if ratio >= 10 else f"{round(100 * ratio)}% of your {rupees(budget)} budget"


# Brand or series names that say which category a product is in, for names the catalogue words miss ("vivo t4x").
BRAND_CATEGORY = {
    **dict.fromkeys(["vivo", "oppo", "iqoo", "realme", "redmi", "poco", "oneplus", "motorola", "moto", "pixel", "iphone",
                     "samsung", "galaxy", "nothing", "infinix", "tecno", "lava", "honor", "nokia", "mobile"], "phone"),
    **dict.fromkeys(["macbook", "victus", "omen", "tuf", "rog", "loq", "legion", "nitro", "ideapad", "vivobook",
                     "zenbook", "aspire", "inspiron", "pavilion", "thinkpad", "thinkbook", "chromebook"], "laptop"),
    **dict.fromkeys(["airpods", "airdopes", "buds", "boult", "tws", "neckband", "earphone"], "earbuds"),
    **dict.fromkeys(["smartwatch", "colorfit", "noisefit", "amazfit", "fitbit", "band"], "watch"),
    **dict.fromkeys(["jbl", "soundbar", "speaker"], "speaker"),
    **dict.fromkeys(["nike", "adidas", "puma", "sneaker", "shoe", "crocs", "skechers"], "shoes"),
    **dict.fromkeys(["textbook", "novel", "book"], "books"),
}

# Words for "best <thing> under ₹X" searches, per category (Gemini's categories and the catalogue's).
CATEGORY_LABEL = {
    "phone": "smartphone", "laptop": "laptop", "tablet": "tablet", "earbuds": "wireless earbuds", "headphones": "headphones",
    "watch": "smartwatch", "speaker": "bluetooth speaker", "camera": "camera", "console": "gaming console",
    "shoes": "shoes", "bag": "backpack", "books": "books", "haircare": "hair dryer", "bicycle": "bicycle",
}


def _category_of(product: str) -> str | None:
    category = detect_category(product)
    if category:
        return category
    for w in _tokens(product):
        if w in BRAND_CATEGORY:
            return BRAND_CATEGORY[w]
    return None


def alternatives_cap(price: float, budget: float | None) -> float:
    """Alternatives must fit the budget when the item is over it, and otherwise simply cost less than the item."""
    return float(budget) if budget and budget < price else round(price * 0.95)


def amazon_search(query: str, max_price: float | None = None) -> str:
    url = "https://www.amazon.in/s?k=" + quote_plus(query.strip())
    if max_price:  # Amazon's price filter is in paise
        url += f"&rh=p_36%3A100-{int(max_price) * 100}"
    return url


def flipkart_search(query: str) -> str:
    return "https://www.flipkart.com/search?q=" + quote(query.strip(), safe="")


def budget_links(thing: str, cap: float) -> list[dict]:
    """Searches for the best <thing> under the cap on the two biggest stores (Flipkart only filters by round
    buckets, so its query carries the limit in words, which its search understands)."""
    label = f"Best {thing} under {rupees(cap)}"
    return [
        {"store": "Amazon India", "label": label, "url": amazon_search(thing, max_price=cap)},
        {"store": "Flipkart", "label": label, "url": flipkart_search(f"{thing} under {int(cap)}")},
    ]


def _ai_picks(ai: dict | None, price: float) -> list[dict]:
    picks = []
    for a in (ai or {}).get("alternatives", []):
        picks.append({
            "name": a["name"], "price": float(a["approx_price"]), "url": amazon_search(a["name"]),
            "why": a.get("why") or f"About {round(100 * (1 - a['approx_price'] / price))}% cheaper",
            "source": "ai", "approx": True,
        })
    return picks


def _same_item_note(price: float, budget: float | None, ai: dict | None, check: dict | None, has_picks: bool) -> dict:
    """One honest sentence about the exact item, then where to look next. Never a dead end."""
    verdict = check["verdict"] if check else None
    over_budget = bool(budget and budget < price)
    if ai and not ai.get("is_specific_model"):  # "watch", "earphones for gym": a kind of thing, not one item
        text = "You asked for a type of product, so here are specific models worth a look"
        text += (f" within your {rupees(budget)} budget." if over_budget else f" under {rupees(price)}.") if has_picks \
            else ". Use the budget searches below to see what fits."
        return {"status": "unknown", "text": text}
    if ai and ai.get("cheaper_same_item"):
        status = "cheaper"
        text = (f"The same item often sells for about {rupees(ai['same_item_best_price'])}. "
                f"Check the stores below before you pay {rupees(price)}.")
    elif verdict in ("high", "overpriced", "robbery"):
        status = "cheaper"
        text = (f"You are paying above the usual price (about {rupees(check['typical'])}), so the same item "
                f"should be cheaper elsewhere. Check the stores below.")
    elif verdict in ("fair", "good", "too_good") or (ai and ai.get("known_model")):
        status = "not_cheaper"
        text = f"This exact item doesn't usually come much cheaper than {rupees(price)}."
    else:
        status = "unknown"
        text = "We couldn't confirm a lower price for this exact item."
    if has_picks:
        text += (f" Here are alternatives within your {rupees(budget)} budget." if over_budget
                 else " Here are alternatives that cost less.")
    else:
        text += " Use the budget searches below to see what fits."
    return {"status": status, "text": text}


def before_you_buy(product: str, price: float, budget: float | None, live_picks: list[dict] | None = None,
                   today: date | None = None, ai: dict | None = None, mrp: float | None = None) -> dict:
    """The whole "Before you buy" answer. `ai` is Gemini's cleaned answer (product_ai.ask) or None (offline).

    `mrp` is the struck-through price a product page shows (read from a screenshot): it is checked against the
    product's usual price so a fake "70% off" is called out."""
    store_query = ai["canonical"] if ai and ai.get("is_specific_model") and ai.get("canonical") else product
    info = price_intel.analyse(product, price, live_picks, today, ai=ai, store_query=store_query)
    ref = info.pop("reference")
    check = info["price_check"]
    # An absurd price (a typo, a rip-off) is no yardstick: compare picks and savings with the top of the normal range.
    anchor = min(price, ref["high"]) if ref and check and check["verdict"] in ("robbery", "overpriced") else price
    cap = min(alternatives_cap(price, budget), anchor if anchor < price else price)

    category = _category_of(product) or (ai or {}).get("category")
    _, cat_picks = catalogue_picks(product, anchor, label="option" if anchor == price else "top-of-range price")
    if not cat_picks and category:
        cat_picks = [p for p in _catalogue_by_category(category, anchor)]
    cat_picks = [{**p, "source": "catalogue", "approx": False} for p in cat_picks if p["price"] <= cap]
    live = [{**p, "source": "live", "approx": False} for p in (live_picks or [])]
    ai_picks = [p for p in _ai_picks(ai, price) if p["price"] <= cap]
    picks, seen = [], set()
    for p in live + ai_picks + cat_picks:  # verified first, then Gemini's real models, then the generic catalogue
        if p["name"].lower() in seen:
            continue
        seen.add(p["name"].lower())
        picks.append(p)
    picks = picks[:4]

    perks = PERKS.get(category or "", []) + PERKS["_default"][:1]
    lunches = int(price // LUNCH_RUPEES)
    nudge = f"{rupees(price)} = {lunches} canteen lunches"
    if budget:
        nudge += f", or {_budget_phrase(price, budget)}"
    saving = anchor - picks[0]["price"] if picks else 0  # what the top pick saves
    if check and check["verdict"] == "too_good":
        saving = 0  # "potential savings" beside a scam warning makes no sense

    thing = (ai or {}).get("search_query") if ai and not ai.get("is_specific_model") else None
    thing = thing or CATEGORY_LABEL.get(category or "") or product
    understood = {
        "name": (ai or {}).get("canonical") or product.strip(),
        "category": category,
        "source": "ai" if ai else ("reference" if ref else "typed"),
    }
    uses_ai = bool(ai_picks and any(p["source"] == "ai" for p in picks)) or bool(check and check.get("source") == "ai")
    return {
        "picks": picks, "perks": perks, "nudge": nudge, "saving": max(saving, 0), "anchor_price": anchor, **info,
        "discount_check": price_intel.discount_check(price, mrp, check),
        "same_item": _same_item_note(price, budget, ai, check, bool(picks)),
        "budget_links": budget_links(thing, cap),
        "understood": understood,
        "ai_note": ("Prices marked ≈ are estimates from Gemini AI, not live prices. Confirm on the store before you pay."
                    if uses_ai else None),
    }


def _catalogue_by_category(category: str, price: float, k: int = 3) -> list[dict]:
    cheaper = sorted((p for p in PRODUCTS if p["category"] == category and p["price"] <= price * 0.95),
                     key=lambda p: -p["price"])
    return [{"name": p["name"], "price": p["price"], "url": p.get("url", ""),
             "why": f"{round(100 * (price - p['price']) / price)}% cheaper than the {rupees(price)} option"}
            for p in cheaper[:k]]


def live_picks_from_deals(deals: list[dict], price: float) -> list[dict]:
    """Turn verified listings from the retailer search into picks (cheapest first)."""
    picks = []
    for d in sorted(deals, key=lambda d: d.get("price", 0)):
        p, url = d.get("price"), d.get("url")
        if not isinstance(p, (int, float)) or not isinstance(url, str) or p >= price:
            continue
        picks.append({
            "name": str(d.get("name") or "Verified listing"), "price": float(p), "url": url,
            "store": str(d.get("store") or ""),
            "why": f"Price verified on {d.get('store', 'a retailer')} just now",
        })
    return picks
