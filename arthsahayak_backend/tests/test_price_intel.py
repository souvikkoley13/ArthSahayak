"""Price check, timing advice and store links for "Before you buy" (offline, deterministic)."""
from datetime import date

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import catalog, price_intel

client = TestClient(app)
DEC_13 = date(2026, 12, 13)


def buy(product, price, budget=None, **kw):
    return catalog.before_you_buy(product, price, budget, today=DEC_13, **kw)


def test_reference_file_is_sane():
    ids = [it["id"] for it in price_intel.ITEMS]
    assert len(ids) == len(set(ids)) >= 30
    for it in price_intel.ITEMS:
        assert 0 < it["low"] <= it["typical"] <= it["high"], it["id"]
        assert len(it["history"]) == 6 and it["history"][-1] == pytest.approx(it["typical"], rel=0.01), it["id"]
        assert it["phrases"], it["id"]


@pytest.mark.parametrize("product,expected", [
    ("Dyson Supersonic Nural Hair Dryer", "dyson-supersonic"),  # the specific entry beats the generic "hair dryer"
    ("some hair dryer", "hair-dryer"),
    ("boAt Airdopes 141", "boat-earbuds"),
    ("Apple AirPods Pro", "airpods"),
    ("PS5 slim", "ps5"),
    ("MacBook Air M3", "macbook"),
    ("Casio fx-991EX calculator", "calculator"),
    ("Nike Air Max shoes", "branded-shoes"),
    ("Sony WH-1000XM5 headphones", "sony-xm"),
    ("JBL Flip 6", "jbl-premium"),
    ("Samsung Galaxy M35", "smartphone"),
])
def test_product_matching(product, expected):
    assert price_intel.match_reference(product)["id"] == expected


def test_unknown_product_is_honest_not_invented():
    r = buy("gold plated spaceship", 5000)
    assert r["price_check"] is None and r["trend"] is None and r["advice"]["action"] == "unknown"
    assert r["stores"] and all(s["kind"] == "search" for s in r["stores"])  # still gets legit places to compare


@pytest.mark.parametrize("price,verdict,action", [
    (419000, "robbery", "skip"),        # the typo / rip-off
    (60000, "overpriced", "skip"),
    (42000, "fair", None),
    (33500, "good", None),
    (9000, "too_good", "careful"),
])
def test_dyson_verdict_bands(price, verdict, action):
    r = buy("Dyson Supersonic hair dryer", price)
    assert r["price_check"]["verdict"] == verdict
    if action:
        assert r["advice"]["action"] == action


def test_robbery_is_measured_against_the_normal_range_not_the_typo():
    r = buy("Dyson Supersonic Nural Hair Dryer", 419000, 3000)
    assert r["price_check"]["headline"] == "Highway robbery" and "10×" in r["price_check"]["detail"]
    assert r["anchor_price"] == 45000 and r["saving"] == 45000 - r["picks"][0]["price"]  # not a ₹4 lakh "saving"
    assert r["nudge"] == "₹4,19,000 = 2618 canteen lunches, or 140× your ₹3,000 budget"
    assert r["picks"] and all(p["price"] < 45000 for p in r["picks"])


def test_priya_story_is_unchanged():
    r = buy("boAt earbuds", 4000, 1800)
    assert r["nudge"] == "₹4,000 = 25 canteen lunches, or 222% of your ₹1,800 budget"
    assert r["saving"] == 2601 and r["anchor_price"] == 4000 and r["price_check"]["verdict"] == "high"


def test_trend_direction_and_history_points():
    rising = buy("laptop", 50000)["trend"]
    assert rising["direction"] == "rising" and rising["change_90d"] >= 4
    assert [p["label"] for p in rising["points"]] == ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    assert buy("laptop", 50000)["advice"]["action"] == "buy_now"
    falling = buy("smartwatch", 3000)
    assert falling["trend"]["direction"] == "falling" and falling["advice"]["action"] == "wait"
    stable = buy("airpods", 14000)
    assert stable["trend"]["direction"] == "stable"


def test_sale_calendar():
    assert price_intel.next_sale(date(2026, 12, 13)) == {"name": "Year-end sales", "in_days": 7, "on_now": False}
    assert price_intel.next_sale(date(2026, 12, 22))["on_now"] is True
    assert price_intel.next_sale(date(2026, 12, 28))["name"] == "Republic Day sales"  # rolls into the next year
    assert price_intel.next_sale(date(2026, 3, 1)) is None  # nothing within 60 days: no made-up urgency
    r = buy("airpods", 14000)  # steady price + sale close -> wait
    assert r["advice"]["action"] == "wait" and "Year-end sales" in r["advice"]["detail"]
    r = catalog.before_you_buy("airpods", 14000, None, today=date(2026, 3, 1))
    assert r["advice"]["action"] == "ok"


def test_store_links_are_legit_https_and_encoded():
    stores = price_intel.store_links("Sony WH 1000XM5 & case", electronics=True)
    assert [s["store"] for s in stores] == ["Amazon India", "Flipkart", "Croma", "Reliance Digital", "Vijay Sales"]
    for s in stores:
        assert s["url"].startswith("https://") and " " not in s["url"] and "&case" not in s["url"]
        assert s["price"] is None and s["kind"] == "search"
    assert [s["store"] for s in price_intel.store_links("calculator", electronics=False)] == ["Amazon India", "Flipkart"]


def test_verified_listings_come_first_and_are_not_duplicated():
    verified = [{"store": "Croma", "url": "https://www.croma.com/p/1", "price": 3500},
                {"store": "Evil", "url": "javascript:alert(1)", "price": 1}]
    stores = price_intel.store_links("earbuds", True, verified)
    assert stores[0] == {"store": "Croma", "url": "https://www.croma.com/p/1", "price": 3500.0, "kind": "verified",
                         "note": "Price verified just now"}
    assert [s["store"] for s in stores].count("Croma") == 1 and all(s["store"] != "Evil" for s in stores)


def test_endpoint_returns_the_new_fields():
    body = client.post("/before-you-buy", json={"product": "Dyson Supersonic Nural Hair Dryer", "price": 419000,
                                                "budget": 3000}).json()
    assert body["price_check"]["verdict"] == "robbery" and body["advice"]["action"] == "skip"
    assert body["trend"]["basis"].startswith("Indicative") and len(body["trend"]["points"]) == 6
    assert body["stores"][0]["kind"] == "search"


def test_no_savings_tile_next_to_a_too_good_to_be_true_warning():
    r = buy("Apple AirPods Pro 2", 1800)
    assert r["price_check"]["verdict"] == "too_good" and r["saving"] == 0
