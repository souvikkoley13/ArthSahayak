"""Before you buy with Gemini's product answer (faked here) and the offline fallbacks around it."""
from datetime import date

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import catalog, product_ai

client = TestClient(app)
DEC_13 = date(2026, 12, 13)

VIVO = {  # what product_ai.clean() returns for "Vivo t4x" at ₹19,000 with a ₹15,000 budget
    "canonical": "vivo T4x 5G", "category": "phone", "is_specific_model": True, "known_model": False,
    "price_range": None, "cheaper_same_item": False, "same_item_best_price": None,
    "alternatives": [{"name": "iQOO Z9x 5G", "approx_price": 13999, "why": "Fast chip, big battery"},
                     {"name": "Moto G64 5G", "approx_price": 14999, "why": "Clean software"}],
    "search_query": "vivo T4x", "grounded": False,
}


def buy(product, price, budget=None, ai=None):
    return catalog.before_you_buy(product, price, budget, today=DEC_13, ai=ai)


def test_vivo_with_gemini_gets_real_alternatives_inside_the_budget():
    r = buy("Vivo t4x", 19000, 15000, ai=VIVO)
    names = [p["name"] for p in r["picks"]]
    assert names[:2] == ["iQOO Z9x 5G", "Moto G64 5G"] and all(p["price"] <= 15000 for p in r["picks"])
    assert r["picks"][0]["approx"] is True and r["picks"][0]["source"] == "ai"
    assert r["picks"][0]["url"] == "https://www.amazon.in/s?k=iQOO+Z9x+5G"  # exact-name search, never a model-made URL
    assert r["understood"] == {"name": "vivo T4x 5G", "category": "phone", "source": "ai"}
    assert "within your ₹15,000 budget" in r["same_item"]["text"]
    assert r["ai_note"] and "estimates" in r["ai_note"]
    assert r["budget_links"][0]["label"] == "Best smartphone under ₹15,000"
    assert "p_36%3A100-1500000" in r["budget_links"][0]["url"]
    assert r["stores"][0]["url"].endswith("vivo+T4x+5G")  # the cleaned model name is what we search for


def test_vivo_without_gemini_is_never_a_dead_end():
    r = buy("Vivo t4x", 19000, 15000)  # Gemini off or failed
    assert r["understood"]["category"] == "phone"
    assert r["price_check"] is None and r["trend"] is None  # "any smartphone" is too broad to call ₹19,000 fair
    assert r["picks"] and all(p["price"] <= 15000 for p in r["picks"])  # catalogue phones that fit the budget
    assert r["budget_links"] and r["same_item"]["text"]


def test_unknown_thing_still_gets_budget_searches_and_a_clear_note():
    r = buy("gold plated spaceship", 5000)
    assert r["picks"] == [] and r["same_item"]["status"] == "unknown"
    assert "budget searches below" in r["same_item"]["text"]
    assert [b["store"] for b in r["budget_links"]] == ["Amazon India", "Flipkart"]


def test_ai_price_range_gives_a_verdict_when_the_reference_has_no_entry():
    ai = {**VIVO, "canonical": "Firefox Bad Attitude bicycle", "category": "bicycle", "known_model": True,
          "price_range": {"low": 9000.0, "typical": 11000.0, "high": 13000.0}, "alternatives": []}
    r = buy("firefox bad attitude cycle", 30000, ai=ai)
    assert r["price_check"]["verdict"] == "robbery" and r["price_check"]["source"] == "ai"
    assert r["trend"] is None  # no invented history for AI-only answers


def test_ai_says_same_item_is_cheaper():
    ai = {**VIVO, "known_model": True, "cheaper_same_item": True, "same_item_best_price": 17499}
    r = buy("Vivo t4x", 19000, ai=ai)
    assert r["same_item"]["status"] == "cheaper" and "₹17,499" in r["same_item"]["text"]


def test_known_item_not_cheaper_elsewhere_says_so():
    ai = {**VIVO, "known_model": True}
    r = buy("Vivo t4x", 19000, 15000, ai=ai)
    assert r["same_item"]["status"] == "not_cheaper"
    assert r["same_item"]["text"].startswith("This exact item doesn't usually come much cheaper")


def test_alternatives_never_exceed_the_cap():
    ai = {**VIVO, "alternatives": [{"name": "Too pricey phone", "approx_price": 18000, "why": "x"}]}
    r = buy("Vivo t4x", 19000, 15000, ai=ai)
    assert all(p["name"] != "Too pricey phone" for p in r["picks"])


@pytest.mark.parametrize("raw,ok", [
    ('```json\n{"understood": true, "canonical": "x", "category": "phone", "alternatives": []}\n```', True),
    ('Sure! {"understood": false}', False),
])
def test_parse_and_clean(raw, ok):
    cleaned = product_ai.clean(product_ai._parse(raw), 1000, 900)
    assert (cleaned is not None) == ok


def test_clean_drops_links_bad_numbers_and_wild_ranges():
    data = {"understood": True, "canonical": "Phone https://evil.example/x", "category": "spaceship",
            "known_model": True, "price_low": 100, "price_typical": 5000, "price_high": 90000,
            "cheaper_same_item": True, "same_item_best_price": "abc",
            "alternatives": [{"name": "A", "approx_price": 500, "why": "see https://evil.example"},
                             {"name": "B", "approx_price": 5000, "why": "over the cap"},
                             {"name": "a", "approx_price": 400, "why": "duplicate"}]}
    c = product_ai.clean(data, price=1000, cap=900)
    assert "http" not in c["canonical"] and c["category"] == "other"
    assert c["price_range"] is None  # 100..90000 is not a believable range
    assert c["cheaper_same_item"] is False
    assert [a["name"] for a in c["alternatives"]] == ["A"] and "http" not in c["alternatives"][0]["why"]


def test_unknown_model_gets_no_invented_price():
    data = {"understood": True, "canonical": "vivo T4x", "category": "phone", "known_model": False,
            "price_low": 13000, "price_typical": 15000, "price_high": 17000,
            "cheaper_same_item": True, "same_item_best_price": 14000, "alternatives": []}
    c = product_ai.clean(data, price=19000, cap=15000)
    assert c["price_range"] is None and c["cheaper_same_item"] is False


def test_endpoint_uses_gemini_answer(monkeypatch):
    monkeypatch.setattr(product_ai, "ask", lambda *a: VIVO)
    body = client.post("/before-you-buy", json={"product": "Vivo t4x", "price": 19000, "budget": 15000}).json()
    assert body["picks"][0]["name"] == "iQOO Z9x 5G" and body["understood"]["source"] == "ai"


def test_endpoint_survives_gemini_failure(monkeypatch):
    monkeypatch.setattr(product_ai, "ask", lambda *a: None)
    r = client.post("/before-you-buy", json={"product": "Vivo t4x", "price": 19000, "budget": 15000})
    assert r.status_code == 200 and r.json()["budget_links"]


def test_priya_demo_never_calls_gemini_and_keeps_its_numbers(monkeypatch):
    def boom(*a):
        raise AssertionError("the demo must not call Gemini")
    monkeypatch.setattr(product_ai, "ask", boom)
    body = client.post("/before-you-buy", json={"product": "boAt earbuds", "price": 4000, "budget": 1800, "demo": True}).json()
    assert body["saving"] == 2601 and body["picks"][0]["price"] == 1399


def test_broad_category_still_catches_the_extremes_and_defers_to_gemini():
    assert buy("vivo phone", 400000)["price_check"]["verdict"] == "robbery"
    assert buy("vivo phone", 1500)["price_check"]["verdict"] == "too_good"
    ai = {**VIVO, "known_model": True, "price_range": {"low": 13000.0, "typical": 14500.0, "high": 16000.0}}
    r = buy("Vivo t4x", 19000, 15000, ai=ai)
    assert r["price_check"]["source"] == "ai" and r["price_check"]["verdict"] == "overpriced"


def test_generic_request_is_not_called_an_exact_item():
    ai = {**VIVO, "canonical": "smartwatch", "category": "watch", "is_specific_model": False,
          "alternatives": [{"name": "Noise ColorFit Pulse", "approx_price": 1499, "why": "x"}]}
    r = buy("watch", 5000, 2000, ai=ai)
    assert r["same_item"]["text"] == ("You asked for a type of product, so here are specific models worth a look "
                                      "within your ₹2,000 budget.")
