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


def before_you_buy(product: str, price: float, budget: float | None, live_picks: list[dict] | None = None,
                   today: date | None = None) -> dict:
    info = price_intel.analyse(product, price, live_picks, today)
    ref = info.pop("reference")
    # An absurd price (a typo, a rip-off) is no yardstick: compare picks and savings with the top of the normal range.
    anchor = min(price, ref["high"]) if ref and info["price_check"]["verdict"] in ("robbery", "overpriced") else price
    category, picks = catalogue_picks(product, anchor, label="option" if anchor == price else "top-of-range price")
    if live_picks:
        picks = (live_picks + picks)[:4]
    perks = PERKS.get(category or "", []) + PERKS["_default"][:1]
    lunches = int(price // LUNCH_RUPEES)
    nudge = f"{rupees(price)} = {lunches} canteen lunches"
    if budget:
        nudge += f", or {_budget_phrase(price, budget)}"
    saving = anchor - picks[0]["price"] if picks else 0
    if info["price_check"] and info["price_check"]["verdict"] == "too_good":
        saving = 0  # "potential savings" beside a scam warning makes no sense
    return {"picks": picks, "perks": perks, "nudge": nudge, "saving": max(saving, 0), "anchor_price": anchor, **info}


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
