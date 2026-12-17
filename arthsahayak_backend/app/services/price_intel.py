"""Price sanity check, timing advice and "check it on these legit stores" links for "Before you buy".

All of it is offline and deterministic: a small curated reference file (`data/price_reference.json`) holds, for common
student purchases, the usual price, the normal range and six monthly points of indicative history. Nothing here is a live
price, and the response says so (`basis`). Live, verified retailer prices (when `LIVE_DEALS` is on) are merged in by
`catalog.before_you_buy` as `verified` stores.
"""
from __future__ import annotations

import calendar
import json
import re
from datetime import date
from pathlib import Path
from urllib.parse import quote, quote_plus

DATA_FILE = Path(__file__).resolve().parents[2] / "data" / "price_reference.json"

_DOC = json.loads(DATA_FILE.read_text(encoding="utf-8"))
AS_OF: str = _DOC["as_of"]  # "YYYY-MM": month of the last history point
BASIS = f"Indicative, curated market ranges (as of {calendar.month_abbr[int(AS_OF[5:7])]} {AS_OF[:4]}), not live prices"


def _norm(text: str) -> list[str]:
    """Lower-case alphanumeric tokens with a trailing plural 's' dropped (airpods -> airpod), digits kept (ps5, 5)."""
    out = []
    for w in re.findall(r"[a-z0-9]+", (text or "").lower()):
        out.append(w[:-1] if len(w) > 3 and w.endswith("s") else w)
    return out


ITEMS: list[dict] = []
for _it in _DOC["items"]:
    ITEMS.append({**_it, "_phrases": [(tuple(_norm(p)), len(_norm(p))) for p in _it["phrases"]]})


def rupees(n: float) -> str:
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


def match_reference(product: str) -> dict | None:
    """The reference entry whose phrase matches the most words of the product name (ties: first in the file)."""
    words = set(_norm(product))
    best, best_len = None, 0
    for it in ITEMS:
        for phrase, n in it["_phrases"]:
            if n > best_len and all(w in words for w in phrase):
                best, best_len = it, n
    return best


# ---------- price check ----------

def _times(x: float) -> str:
    return f"{x:.0f}×" if x >= 10 else f"{x:.1f}×"


def price_check(item: dict, price: float) -> dict:
    typical, low, high = item["typical"], item["low"], item["high"]
    ratio = price / typical
    rng = f"{rupees(low)} to {rupees(high)}"
    if price >= 2 * high:
        verdict = "robbery"
        headline = "Highway robbery"
        detail = (f"{item['name']} usually costs about {rupees(typical)} (normal range {rng}). {rupees(price)} is "
                  f"{_times(ratio)} the usual price, and nobody legit sells it for that. Check the number you typed, "
                  f"or treat the listing as a rip-off.")
    elif price > high:
        verdict = "overpriced"
        headline = "Overpriced"
        detail = (f"About {round(100 * (ratio - 1))}% above the usual {rupees(typical)}, and above the top of the normal "
                  f"range ({rupees(high)}). You can almost certainly get this for less.")
    elif price > typical * 1.15:
        verdict = "high"
        headline = "A bit pricey"
        detail = (f"Above the usual {rupees(typical)} but still inside the normal range ({rng}). "
                  f"Compare the stores below before you pay.")
    elif price >= typical * 0.85 or price >= low:
        verdict = "fair" if price >= typical * 0.85 else "good"
        headline = "Fair price" if verdict == "fair" else "Good price"
        detail = (f"In line with the usual {rupees(typical)} (normal range {rng})." if verdict == "fair"
                  else f"Below the usual {rupees(typical)} and inside the normal range ({rng}).")
    elif price >= low * 0.6:
        verdict = "good"
        headline = "Very cheap"
        detail = (f"Below the normal range ({rng}). Fine if it is used or refurbished; otherwise check the seller "
                  f"and the warranty.")
    else:
        verdict = "too_good"
        headline = "Too good to be true"
        detail = (f"Far below the normal range ({rng}). Unless it is used or refurbished, this is how scam listings "
                  f"look. Check the seller, and never pay a stranger by UPI first.")
    return {
        "verdict": verdict, "headline": headline, "detail": detail, "product": item["name"],
        "typical": float(typical), "low": float(low), "high": float(high), "ratio": round(ratio, 2),
    }


# ---------- "70% off" reality check ----------

INFLATED_MRP = 1.4   # an MRP this far above the usual price is not a price anyone really pays
REAL_DISCOUNT = 0.85  # a price at least this far below the usual price is a real saving
BIG_CLAIM_PCT = 40    # without a usual price to compare, only a loud discount is worth a warning


def discount_check(price: float, mrp: float | None, check: dict | None) -> dict | None:
    """Compare the page's discount with the product's usual price. None when the page shows no real discount.

    `check` is the price check from `price_check()` (its `typical` is the yardstick), or None when we do not
    know the product's usual price; then only a big claimed discount gets a gentle "can't tell" note.
    """
    if not mrp or mrp <= price * 1.05:
        return None
    claimed = round(100 * (1 - price / mrp))
    if check is None:
        if claimed < BIG_CLAIM_PCT:
            return None
        return {
            "verdict": "unknown", "headline": "Big discount, check it", "claimed_pct": claimed, "real_pct": None,
            "mrp": float(mrp), "typical": None, "source": None,
            "detail": (f"The page shows {claimed}% off {rupees(mrp)}. An MRP is often set far above what a product really "
                       f"sells for, and we don't know this product's usual price, so compare the stores below."),
        }
    typical = check["typical"]
    real = round(100 * (1 - price / typical))
    base = {"claimed_pct": claimed, "real_pct": real, "mrp": float(mrp), "typical": float(typical),
            "source": check.get("source", "reference")}
    if mrp >= typical * INFLATED_MRP and price >= typical * REAL_DISCOUNT:
        if real >= 3:
            tail = f"Against the usual price you save about {real}%."
        elif real > -3:
            tail = "Against the usual price you save nothing."
        else:
            tail = f"The price is actually {abs(real)}% above the usual price."
        return {**base, "verdict": "inflated", "headline": "Fake discount",
                "detail": f"The page shows {claimed}% off {rupees(mrp)}, but this usually sells for about {rupees(typical)}. {tail}"}
    if price < typical * REAL_DISCOUNT:
        return {**base, "verdict": "real", "headline": "A real discount",
                "detail": (f"The page shows {claimed}% off {rupees(mrp)}, and the price is about {real}% below what this "
                           f"usually sells for ({rupees(typical)}).")}
    return {**base, "verdict": "fair", "headline": "The discount looks normal",
            "detail": f"The {claimed}% off {rupees(mrp)} is close to the usual price of about {rupees(typical)}."}


# ---------- trend and timing ----------

def _labels(n: int) -> list[str]:
    year, month = (int(x) for x in AS_OF.split("-"))
    out = []
    for back in range(n - 1, -1, -1):
        m = (month - 1 - back) % 12 + 1
        out.append(calendar.month_abbr[m])
    return out


# (name, month, day): the usual start of each big Indian online sale. Dates move a little every year.
SALES = [
    ("Republic Day sales", 1, 13), ("Prime Day", 7, 12), ("Independence Day sales", 8, 1),
    ("Big Billion Days / Great Indian Festival", 9, 23), ("Diwali sales", 10, 20),
    ("Black Friday sales", 11, 27), ("Year-end sales", 12, 20),
]
SALE_WINDOW_DAYS = 60


def next_sale(today: date) -> dict | None:
    best = None
    for name, month, day in SALES:
        for year in (today.year, today.year + 1):
            starts = date(year, month, day)
            delta = (starts - today).days
            if -6 <= delta <= SALE_WINDOW_DAYS and (best is None or delta < best["in_days"]):
                best = {"name": name, "in_days": max(delta, 0), "on_now": delta <= 0}
    return best


def trend(item: dict) -> dict:
    hist = [float(x) for x in item["history"]]
    labels = _labels(len(hist))
    now = hist[-1]
    c30 = round(100 * (now / hist[-2] - 1), 1)
    c90 = round(100 * (now / hist[-4] - 1), 1) if len(hist) >= 4 else c30
    direction = "rising" if c90 >= 4 else "falling" if c90 <= -4 else "stable"
    lo_i = min(range(len(hist)), key=lambda i: hist[i])
    return {
        "direction": direction, "change_30d": c30, "change_90d": c90,
        "points": [{"label": l, "price": p} for l, p in zip(labels, hist)],
        "lowest": {"label": labels[lo_i], "price": hist[lo_i]},
        "basis": BASIS,
    }


def advice(check: dict | None, tr: dict | None, sale: dict | None, electronics: bool) -> dict:
    if not check:
        return {"action": "unknown", "headline": "We can't judge this price yet",
                "detail": "We don't know this product's usual price yet, so compare the stores below before you pay."}
    verdict = check["verdict"]
    if verdict in ("robbery", "overpriced"):
        return {"action": "skip", "headline": "Don't buy at this price",
                "detail": "Use the cheaper picks and the stores below, or re-check the price you typed."}
    if verdict == "too_good":
        return {"action": "careful", "headline": "Be careful with this one",
                "detail": "A price this low is a classic scam pattern. Paste the seller's message into Check first."}
    extra = " Compare the stores below first." if verdict == "high" else ""
    direction = tr["direction"] if tr else "stable"
    if tr and direction == "rising":
        return {"action": "buy_now", "headline": "Prices are rising, don't wait long",
                "detail": f"The usual price is up {tr['change_90d']:g}% over three months. If you need it, buying "
                          f"sooner is safer.{extra}"}
    if tr and direction == "falling":
        return {"action": "wait", "headline": "Prices are falling, wait if you can",
                "detail": f"The usual price is down {abs(tr['change_90d']):g}% over three months and still drifting. "
                          f"Waiting a few weeks may save more.{extra}"}
    if electronics and sale:
        when = "likely on right now" if sale["on_now"] else f"usually about {sale['in_days']} days away"
        return {"action": "wait", "headline": "A big sale is close",
                "detail": f"Next big sale: {sale['name']}, {when}. If it isn't urgent, wait and compare then.{extra}"}
    return {"action": "ok", "headline": "No reason to rush or wait",
            "detail": (f"The usual price has been steady.{extra}" if tr else f"Nothing suggests waiting.{extra}")}


# ---------- other legit stores ----------
# Search formats checked in a real browser on 13 Dec 2026 (the old /search URLs of Reliance Digital and Vijay Sales 404).

STORES = [
    ("Amazon India", "https://www.amazon.in/s?k={q}", False),
    ("Flipkart", "https://www.flipkart.com/search?q={q}", False),
    ("Croma", "https://www.croma.com/searchB?q={q}&text={q}", True),
    ("Reliance Digital", "https://www.reliancedigital.in/products?q={p}", True),
    ("Vijay Sales", "https://www.vijaysales.com/search-listing?q={p}", True),
]


def store_links(product: str, electronics: bool = True, verified: list[dict] | None = None) -> list[dict]:
    """Verified live listings first (they carry a price), then search links for the remaining legit retailers."""
    out: list[dict] = []
    seen: set[str] = set()
    for v in verified or []:
        store = str(v.get("store") or "").strip()
        url = v.get("url")
        if not store or not isinstance(url, str) or not url.startswith("https://"):
            continue
        seen.add(store)
        out.append({"store": store, "url": url, "price": float(v["price"]), "kind": "verified",
                    "note": "Price verified just now"})
    q, p = quote_plus(product.strip()), quote(product.strip(), safe="")
    for store, template, electronics_only in STORES:
        if store in seen or (electronics_only and not electronics):
            continue
        out.append({"store": store, "url": template.format(q=q, p=p), "price": None, "kind": "search",
                    "note": "Opens a search, check the price there"})
    return out


# ---------- one call for the route ----------

BROAD_RANGE = 12  # high/low above this is a whole category ("smartphone"), not one product

ELECTRONIC_CATEGORIES = {"phone", "laptop", "tablet", "earbuds", "headphones", "watch", "speaker", "camera", "console",
                         "accessory", "haircare", "appliance"}


def analyse(product: str, price: float, verified: list[dict] | None = None, today: date | None = None,
            ai: dict | None = None, store_query: str | None = None) -> dict:
    """Everything new in the "Before you buy" answer. `reference` is the matched entry (or None) for the caller.

    The curated reference wins when it knows the product (deterministic, has history). Otherwise Gemini's price
    range (`ai`, see product_ai) is used for the verdict, marked as an estimate, with no trend line.
    """
    item = match_reference(product)
    if item and item["high"] / item["low"] > BROAD_RANGE and ai and ai.get("price_range"):
        item = None  # Gemini's range for this exact product beats a whole-category range
    if item is None and ai and ai.get("price_range"):
        r = ai["price_range"]
        item = {"name": ai.get("canonical") or product, "typical": r["typical"], "low": r["low"], "high": r["high"],
                "electronics": ai.get("category") in ELECTRONIC_CATEGORIES, "history": None, "source": "ai"}
    electronics = item["electronics"] if item else (ai.get("category") in ELECTRONIC_CATEGORIES if ai else True)
    check = price_check(item, price) if item else None
    broad = bool(item and item["high"] / item["low"] > BROAD_RANGE)
    if check and broad and check["verdict"] not in ("robbery", "too_good"):
        check = None  # only the extremes are safe to call on such a wide range
    if check:
        check["source"] = item.get("source", "reference")
    tr = trend(item) if item and item.get("history") and not broad else None
    sale = next_sale(today or date.today()) if electronics else None
    return {
        "reference": item,
        "price_check": check,
        "trend": ({**tr, "next_sale": sale} if tr else None),
        "next_sale": sale,  # also without a price history, so the wishlist can time a purchase around a big sale
        "advice": advice(check, tr, sale, electronics),
        "stores": store_links(store_query or product, electronics, verified),
    }
