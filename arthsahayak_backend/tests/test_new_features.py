"""Tests for the semi-final features: /read-product (screenshot to product) and /parse-spends (money diary).

Gemini is never called: the product reader is replaced by a fake, and the diary's AI step is switched off
unless a test fakes it. The spend lines below are also the set behind the deck's "read with no AI" number.
"""
import base64
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import product_reader, spend_parser

client = TestClient(app)
PNG_B64 = base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"\x00" * 64).decode()
TODAY = date(2026, 12, 16)


@pytest.fixture(autouse=True)
def _no_ai(monkeypatch):
    monkeypatch.setenv("DIARY_AI", "false")


# ---------- /read-product ----------

def test_read_product_returns_name_and_price(monkeypatch):
    monkeypatch.setattr(product_reader, "read", lambda data, mime: {
        "name": "boAt Airdopes 141", "price": 1299, "mrp": 4490, "store": "amazon"})
    r = client.post("/read-product", json={"image_b64": PNG_B64})
    assert r.status_code == 200
    assert r.json() == {"name": "boAt Airdopes 141", "price": 1299, "mrp": 4490, "store": "amazon"}


def test_read_product_not_a_product_is_422(monkeypatch):
    monkeypatch.setattr(product_reader, "read", lambda data, mime: None)
    r = client.post("/read-product", json={"image_b64": PNG_B64})
    assert r.status_code == 422


def test_read_product_gemini_down_is_503_without_details(monkeypatch):
    def boom(data, mime):
        raise RuntimeError("GEMINI_API_KEY=secret")
    monkeypatch.setattr(product_reader, "read", boom)
    r = client.post("/read-product", json={"image_b64": PNG_B64})
    assert r.status_code == 503
    assert "secret" not in r.text


def test_read_product_rejects_non_images():
    r = client.post("/read-product", json={"image_b64": base64.b64encode(b"hello, not an image").decode()})
    assert r.status_code == 415


@pytest.mark.parametrize("raw, expected", [
    ('{"is_product": true, "name": "Redmi 13C", "price": "₹7,999", "mrp": 9999, "store": "flipkart"}',
     {"name": "Redmi 13C", "price": 7999, "mrp": 9999, "store": "flipkart"}),
    ('```json\n{"is_product": true, "name": "Shoes", "price": 899, "mrp": 899, "store": "myntra"}\n```',
     {"name": "Shoes", "price": 899, "mrp": None, "store": "myntra"}),  # MRP equal to price is no discount
    ('{"is_product": true, "name": "Pen www.evil.example", "price": 5, "store": "weird"}',
     {"name": "Pen", "price": None, "mrp": None, "store": "other"}),  # links stripped, tiny price dropped
    ('{"is_product": false}', None),
])
def test_product_reader_cleans_model_output(raw, expected):
    assert product_reader.clean(product_reader.parse(raw)) == expected


# ---------- money diary ----------

# (text, [(item, amount, category)]). All of these must be read by the rules alone.
RULE_CASES = [
    ("chai 20, auto 60 aur 450 ki book", [("chai", 20, "food"), ("auto", 60, "travel"), ("book", 450, "study")]),
    ("kal 2 sau ka recharge", [("recharge", 200, "phone")]),
    ("1.2k swiggy", [("swiggy", 1200, "food")]),
    ("movie 250 + popcorn 180", [("movie", 250, "fun"), ("popcorn", 180, "food")]),
    ("Rs 120 canteen lunch", [("canteen lunch", 120, "food")]),
    ("metro 40 and xerox 15", [("metro", 40, "travel"), ("xerox", 15, "study")]),
    ("₹1,499 jeans from myntra", [("jeans from myntra", 1499, "shopping")]),
    ("medicine 230", [("medicine", 230, "health")]),
    ("hostel rent 6000", [("hostel rent", 6000, "rent")]),
    ("Rs 299.00 debited from A/c XX1234 to VPA swiggy@icici on 16-12-26. UPI Ref 1234", [("swiggy", 299, "food")]),
    ("Sent Rs.150.00 From HDFC Bank A/C x1234 To RAHUL KUMAR On 16/12/26 Ref 5321", [("rahul kumar", 150, "other")]),
]


@pytest.mark.parametrize("text, expected", RULE_CASES)
def test_rules_read_common_lines(text, expected):
    out = spend_parser.parse(text, TODAY)
    got = [(e["item"], e["amount"], e["category"]) for e in out["entries"]]
    assert got == [(i, float(a), c) for i, a, c in expected]
    assert all(e["source"] == "rule" for e in out["entries"])
    assert out["unparsed"] == []


def test_kal_means_yesterday():
    out = spend_parser.parse("kal chai 20", TODAY)
    assert out["entries"][0]["date"] == "2026-12-15"


def test_credit_sms_is_income_not_spend():
    out = spend_parser.parse("₹500 credited to your account by UPI", TODAY)
    assert out["entries"][0]["kind"] == "income"


def test_numbers_inside_names_are_not_amounts():
    out = spend_parser.parse("vivo t4x 5g 13999", TODAY)
    assert [(e["item"], e["amount"]) for e in out["entries"]] == [("vivo t4x 5g", 13999.0)]


def test_line_without_amount_is_left_for_ai_or_student():
    out = spend_parser.parse("canteen thali", TODAY)
    assert out["entries"] == [] and out["unparsed"] == ["canteen thali"]


def test_ai_reads_only_the_leftovers(monkeypatch):
    seen = {}

    def fake_ai(pieces, today):
        seen["pieces"] = pieces
        return [spend_parser._entry("canteen thali", 90, today, "ai")]
    monkeypatch.setattr(spend_parser, "parse_ai", fake_ai)
    out = spend_parser.parse("chai 20, canteen thali nabbe rupaye", TODAY)
    assert seen["pieces"] == ["canteen thali nabbe rupaye"]
    assert [e["source"] for e in out["entries"]] == ["rule", "ai"]


def test_ai_output_is_validated():
    raw = '[{"item": "thali http://x.y", "amount": 90, "category": "food"}, {"item": "x", "amount": -5}, "bad"]'
    out = spend_parser.clean_ai(raw, TODAY)
    assert [(e["item"], e["amount"], e["source"]) for e in out] == [("thali", 90.0, "ai")]


def test_parse_spends_route_contract():
    r = client.post("/parse-spends", json={"text": "chai 20, auto 60", "today": "2026-12-16"})
    assert r.status_code == 200
    body = r.json()
    assert set(body) == {"entries", "unparsed"}
    assert set(body["entries"][0]) == {"item", "amount", "category", "date", "kind", "source"}
    assert body["entries"][0]["date"] == "2026-12-16"


def test_parse_spends_rejects_empty():
    assert client.post("/parse-spends", json={"text": "   "}).status_code == 422


def test_rules_share_for_the_deck():
    """Share of example lines read with no AI call; P4 quotes this number on the tech slide."""
    lines = [t for t, _ in RULE_CASES] + ["canteen thali", "kal chai 20", "auto 60"]
    ruled = sum(1 for t in lines if not spend_parser.parse(t, TODAY)["unparsed"])
    assert ruled / len(lines) >= 0.85


def test_day_word_applies_from_where_it_is_said():
    out = spend_parser.parse("chai 20, samosa 30, kal recharge 299", TODAY)["entries"]
    dates = [e["date"] for e in out]
    y = (TODAY - timedelta(days=1)).isoformat()
    assert dates == [TODAY.isoformat(), TODAY.isoformat(), y]
    out = spend_parser.parse("kal chai 20, samosa 30", TODAY)["entries"]
    assert {e["date"] for e in out} == {y}
