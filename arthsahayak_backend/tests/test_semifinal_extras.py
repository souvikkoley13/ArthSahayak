"""Semi-final extras on top of test_new_features.py: the "70% off" reality check, Hindi (Devanagari) diary lines,
and the Buy route's new `mrp` field. Gemini is never called."""
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import catalog, price_intel, spend_parser

client = TestClient(app)
TODAY = date(2026, 12, 16)
DEC_13 = date(2026, 12, 13)


@pytest.fixture(autouse=True)
def _no_ai(monkeypatch):
    monkeypatch.setenv("DIARY_AI", "false")


# ---------- "70% off" reality check (boAt earbuds: usual price 1,800, normal range 700 to 4,500) ----------

def buy(product, price, mrp=None):
    return catalog.before_you_buy(product, price, None, today=DEC_13, mrp=mrp)


def test_inflated_mrp_is_called_a_fake_discount():
    d = buy("boAt Airdopes 141", 1799, mrp=4490)["discount_check"]
    assert d["verdict"] == "inflated" and d["headline"] == "Fake discount"
    assert d["claimed_pct"] == 60 and d["real_pct"] == 0 and d["typical"] == 1800
    assert "usually sells for about ₹1,800" in d["detail"] and "save nothing" in d["detail"]


def test_price_above_the_usual_is_said_plainly():
    d = buy("boAt Airdopes 141", 2100, mrp=4490)["discount_check"]
    assert d["verdict"] == "inflated" and d["real_pct"] == -17
    assert "actually 17% above" in d["detail"]


def test_a_small_real_saving_is_still_called_inflated_when_the_mrp_is_fiction():
    d = buy("boAt Airdopes 141", 1600, mrp=4490)["discount_check"]  # 11% under usual, MRP 2.5x usual
    assert d["verdict"] == "inflated" and d["real_pct"] == 11 and "about 11%" in d["detail"]


def test_a_price_well_under_the_usual_is_a_real_discount():
    d = buy("boAt Airdopes 141", 1200, mrp=4490)["discount_check"]
    assert d["verdict"] == "real" and d["real_pct"] == 33


def test_a_modest_mrp_near_the_usual_price_is_normal():
    d = buy("boAt Airdopes 141", 1700, mrp=1999)["discount_check"]
    assert d["verdict"] == "fair" and d["claimed_pct"] == 15


def test_no_visible_discount_means_no_card():
    assert buy("boAt Airdopes 141", 1799)["discount_check"] is None
    assert buy("boAt Airdopes 141", 1799, mrp=1799)["discount_check"] is None
    assert buy("boAt Airdopes 141", 1799, mrp=1850)["discount_check"] is None  # under a 5% gap is not a discount


def test_unknown_product_only_warns_about_loud_claims_and_invents_nothing():
    loud = buy("gold plated spaceship", 3000, mrp=9000)["discount_check"]
    assert loud["verdict"] == "unknown" and loud["typical"] is None and loud["real_pct"] is None
    assert "67% off" in loud["detail"]
    assert buy("gold plated spaceship", 3000, mrp=3300)["discount_check"] is None


def test_discount_check_matches_the_response_model():
    r = client.post("/before-you-buy", json={"product": "boAt Airdopes 141", "price": 1799, "mrp": 4490})
    assert r.status_code == 200
    assert r.json()["discount_check"]["verdict"] == "inflated"
    assert client.post("/before-you-buy", json={"product": "boAt Airdopes 141", "price": 1799}).json()["discount_check"] is None


def test_the_priya_demo_is_untouched_by_the_new_field():
    r = client.post("/before-you-buy", json={"product": "boAt earbuds", "price": 4000, "budget": 1800, "demo": True, "mrp": 9000})
    assert r.status_code == 200 and r.json()["picks"][0]["price"] == 1399 and r.json()["saving"] == 2601


@pytest.mark.parametrize("bad", [0, -5, 10_000_001])
def test_bad_mrp_is_refused(bad):
    r = client.post("/before-you-buy", json={"product": "boAt Airdopes 141", "price": 1799, "mrp": bad})
    assert r.status_code == 422


# ---------- diary: Hindi voice (Chrome hi-IN answers in Devanagari) ----------

def rows(text):
    out = spend_parser.parse(text, TODAY)
    return [(e["item"], e["amount"], e["category"], e["date"]) for e in out["entries"]], out["unparsed"]


def test_devanagari_lines_are_read_by_the_rules():
    got, left = rows("चाय 20, ऑटो 60 और 450 की किताब")
    assert got == [("चाय", 20.0, "food", "2026-12-16"), ("ऑटो", 60.0, "travel", "2026-12-16"),
                   ("किताब", 450.0, "study", "2026-12-16")]
    assert left == []


def test_devanagari_day_words_and_amount_words():
    yesterday = (TODAY - timedelta(days=1)).isoformat()
    got, _ = rows("कल रिचार्ज 299")
    assert got == [("रिचार्ज", 299.0, "phone", yesterday)]
    got, _ = rows("2 सौ का खाना")
    assert got == [("खाना", 200.0, "food", "2026-12-16")]
    got, _ = rows("1 हज़ार किराया")
    assert got == [("किराया", 1000.0, "rent", "2026-12-16")]


def test_devanagari_rupee_words_do_not_end_up_in_the_item():
    got, _ = rows("समोसा 30 रुपये")
    assert got == [("समोसा", 30.0, "food", "2026-12-16")]


def test_devanagari_piece_without_an_amount_is_kept_for_the_ai_not_dropped():
    got, left = rows("चाय 20, थाली")
    assert [g[0] for g in got] == ["चाय"] and left == ["थाली"]


def test_english_lines_are_unchanged_by_the_hindi_layer():
    got, left = rows("chai 20, kal recharge 299, vivo t4x 5g 13999")
    assert [g[:3] for g in got] == [("chai", 20.0, "food"), ("recharge", 299.0, "phone"), ("vivo t4x 5g", 13999.0, "other")]
    assert left == []


def test_the_price_intel_constants_are_what_the_deck_says():
    assert price_intel.INFLATED_MRP == 1.4 and price_intel.REAL_DISCOUNT == 0.85


def test_next_sale_is_sent_for_electronics_even_without_a_price_history():
    r = buy("gold plated spaceship", 5000)  # unknown product: no trend, but electronics default is on
    assert r["trend"] is None and r["next_sale"] and set(r["next_sale"]) == {"name", "in_days", "on_now"}
    shoes = catalog.before_you_buy("Nike Air Max shoes", 5000, None, today=DEC_13)
    assert shoes["next_sale"] is None or isinstance(shoes["next_sale"], dict)


# ---------- spoken amounts in Roman Hindi ----------

@pytest.mark.parametrize("said,amount", [
    ("recharge do sau 99", 299),
    ("teen sau ka khana", 300),
    ("dedh hazaar ka phone", 1500),
    ("dhai hazaar rent", 2500),
    ("paanch sau ki book", 500),
    ("ek hazaar 200 rent", 1200),
    ("do hazaar 500 hostel", 2500),
    ("dedh sau xerox", 150),
    ("do sau 250 phone", None),  # two numbers, not one: never merged into 450
])
def test_roman_hindi_number_words_become_digits(said, amount):
    out = spend_parser.parse(said, TODAY)
    if amount is None:
        assert out["entries"] == [] and out["unparsed"]  # ambiguous: handed back, never guessed
        return
    assert [e["amount"] for e in out["entries"]] == [float(amount)]


def test_do_sau_99_is_299_not_99():
    out = spend_parser.parse("chai 20, auto 60, kal recharge do sau 99", TODAY)
    assert [(e["item"], e["amount"]) for e in out["entries"]] == [("chai", 20.0), ("auto", 60.0), ("recharge", 299.0)]


def test_the_word_do_alone_is_still_just_a_word():
    out = spend_parser.parse("pizza do 250", TODAY)  # "do" without sau/hazaar is not a number here
    assert [e["amount"] for e in out["entries"]] == [250.0]
