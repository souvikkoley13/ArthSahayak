"""Tests for the frontend-facing routes (/analyze, /before-you-buy) and their helpers.

The saved classifier, OCR and Gemini are replaced by fakes so these run anywhere in a
second; `scripts`-style live checks are done separately.
"""
import base64

import pytest
from fastapi.testclient import TestClient

from app.api import adapter_routes
from app.main import app
from app.services import analyze, catalog, domain_age, red_flags, scam_service

client = TestClient(app)

PRIYA_SCAM = (
    "Hi Priya! Work from home job: like YouTube videos and earn ₹2,500 per day. Pay ₹499 registration fee to join. "
    "DM us on Telegram now, only 10 seats left! Register at earn-daily.xyz/join"
)
PRIYA_REAL = (
    "Hi, this is the HR team at Nimbus Labs. You have an interview on Monday 11 AM for the SDE internship. "
    "Stipend 25,000 per month. Please confirm on this email."
)
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32

# Field names the frontend's zod schemas require (frontend/lib/api.ts).
ANALYZE_KEYS = {"score", "band", "text", "flags", "domains", "explanation", "alternatives", "signals", "mode"}
FLAG_KEYS = {"start", "end", "type", "reason", "source"}
SIGNAL_KEYS = {"llm", "rules", "domain", "model"}
BUY_KEYS = {"picks", "perks", "nudge", "saving", "anchor_price", "discount_check", "price_check", "trend", "next_sale",
            "advice", "stores", "same_item", "budget_links", "understood", "ai_note"}
PICK_KEYS = {"name", "price", "why", "url", "source", "approx"}


@pytest.fixture(autouse=True)
def _offline(monkeypatch):
    monkeypatch.setenv("WHOIS_LIVE", "false")  # demo domains come from data/domain_cache.json
    monkeypatch.delenv("LIVE_DEALS", raising=False)


def fake_model(prob):
    def predict(message):
        return {"prediction": "SCAM" if prob >= 50 else "LEGIT", "scam_probability": prob, "risk": "X",
                "reasoning": "r", "signals": []}
    return predict


# ---------- /analyze: text ----------

def test_priya_scam_matches_contract_and_scores_high(monkeypatch):
    monkeypatch.setattr(scam_service, "predict_text", fake_model(97.4))
    r = client.post("/analyze", json={"text": PRIYA_SCAM, "lang": "en"})
    assert r.status_code == 200
    body = r.json()
    assert set(body) == ANALYZE_KEYS
    assert set(body["signals"]) == SIGNAL_KEYS
    assert all(set(f) == FLAG_KEYS for f in body["flags"])
    assert body["score"] >= 90 and body["band"] == "scam" and body["mode"] == "full"
    assert body["text"] == PRIYA_SCAM
    kinds = {f["type"] for f in body["flags"]}
    assert {"upfront_fee", "unrealistic_pay", "off_platform_contact", "urgency", "task_scam", "suspicious_link"} <= kinds
    # highlights land on the right words, sorted and never overlapping
    spans = [(f["start"], f["end"]) for f in body["flags"]]
    assert spans == sorted(spans) and all(a[1] <= b[0] for a, b in zip(spans, spans[1:]))
    by_type = {f["type"]: PRIYA_SCAM[f["start"]:f["end"]] for f in body["flags"]}
    assert by_type["upfront_fee"] == "Pay ₹499 registration fee"
    assert by_type["unrealistic_pay"] == "₹2,500 per day"
    assert by_type["suspicious_link"] == "earn-daily.xyz/join"
    assert body["domains"] == [{"host": "earn-daily.xyz", "age_days": 9}]
    assert body["signals"]["domain"] == 95.0 and body["signals"]["model"] == 97.4 and body["signals"]["llm"] is None
    assert len(body["alternatives"]) == 3 and all(set(a) == {"title", "pay", "url", "why"} for a in body["alternatives"])
    assert "9 days" in next(f["reason"] for f in body["flags"] if f["type"] == "suspicious_link")


def test_genuine_offer_is_safe_with_no_flags_or_alternatives(monkeypatch):
    monkeypatch.setattr(scam_service, "predict_text", fake_model(4.0))
    body = client.post("/analyze", json={"text": PRIYA_REAL, "lang": "en"}).json()
    assert body["band"] == "safe" and body["score"] < 35
    assert body["flags"] == [] and body["alternatives"] == [] and body["domains"] == []
    assert "not a guarantee" in body["explanation"]


def test_hinglish_changes_reasons_and_explanation(monkeypatch):
    monkeypatch.setattr(scam_service, "predict_text", fake_model(90))
    en = client.post("/analyze", json={"text": PRIYA_SCAM, "lang": "en"}).json()
    hi = client.post("/analyze", json={"text": PRIYA_SCAM, "lang": "hinglish"}).json()
    assert en["score"] == hi["score"]
    assert [f["reason"] for f in en["flags"]] != [f["reason"] for f in hi["flags"]]
    assert "khatre" in hi["explanation"] and "warning sign" in en["explanation"]


def test_classifier_failure_falls_back_to_rules_only(monkeypatch):
    def boom(message):
        raise RuntimeError("model missing")
    monkeypatch.setattr(scam_service, "predict_text", boom)
    body = client.post("/analyze", json={"text": PRIYA_SCAM, "lang": "en"}).json()
    assert body["mode"] == "rules_only" and body["signals"]["model"] is None
    assert body["score"] >= 70  # rules + young domain alone still catch the demo scam


def test_negated_fee_is_not_flagged(monkeypatch):
    monkeypatch.setattr(scam_service, "predict_text", fake_model(10))
    body = client.post("/analyze", json={"text": "There is no registration fee. We never ask you to pay a fee."}).json()
    assert body["flags"] == [] and body["band"] == "safe"


def test_offsets_are_utf16_so_emoji_do_not_shift_highlights(monkeypatch):
    monkeypatch.setattr(scam_service, "predict_text", fake_model(80))
    text = "🚨🚨 Pay ₹499 registration fee now"
    flag = next(f for f in client.post("/analyze", json={"text": text}).json()["flags"] if f["type"] == "upfront_fee")
    utf16 = text.encode("utf-16-le")
    assert utf16[flag["start"] * 2:flag["end"] * 2].decode("utf-16-le") == "Pay ₹499 registration fee"


@pytest.mark.parametrize("payload", [
    {}, {"text": "   "}, {"text": "x" * 5001}, {"text": "hello", "lang": "fr"},
])
def test_analyze_rejects_bad_input(payload):
    r = client.post("/analyze", json=payload)
    assert r.status_code == 422
    assert r.json()["detail"]


# ---------- /analyze: screenshots ----------

def _b64(data: bytes, prefix: str = "") -> str:
    return prefix + base64.b64encode(data).decode()


def test_screenshot_is_read_then_scored_and_temp_file_removed(monkeypatch, tmp_path):
    monkeypatch.setattr(adapter_routes, "UPLOAD_DIR", str(tmp_path))
    seen = {}

    def fake_process(path):
        seen["exists"] = __import__("os").path.isfile(path)
        seen["suffix"] = path[-4:]
        return {"original_text": "o", "cleaned_text": "c", "translated_text": PRIYA_SCAM, "prediction": "SCAM",
                "scam_probability": 98.3, "risk": "VERY HIGH", "reasoning": "", "signals": []}

    monkeypatch.setattr(scam_service, "process_image", fake_process)
    r = client.post("/analyze", json={"image_b64": _b64(PNG, "data:image/png;base64,"), "lang": "en"})
    assert r.status_code == 200
    body = r.json()
    assert seen == {"exists": True, "suffix": ".png"}
    assert body["text"] == PRIYA_SCAM and body["band"] == "scam" and body["mode"] == "full"
    assert list(tmp_path.iterdir()) == []  # nothing left behind


def test_raw_base64_jpeg_is_accepted(monkeypatch, tmp_path):
    monkeypatch.setattr(adapter_routes, "UPLOAD_DIR", str(tmp_path))
    monkeypatch.setattr(scam_service, "process_image", lambda p: {
        "translated_text": "hello", "scam_probability": 3.0, "prediction": "LEGIT", "risk": "VERY LOW"})
    assert client.post("/analyze", json={"image_b64": _b64(b"\xff\xd8\xff\xe0" + b"0" * 20)}).status_code == 200


@pytest.mark.parametrize("image,status", [
    ("not base64 !!!", 422),
    (_b64(b"GIF89a-not-allowed"), 415),
    (_b64(b""), 422),
])
def test_bad_images_are_rejected_with_clear_status(image, status):
    r = client.post("/analyze", json={"image_b64": image})
    assert r.status_code == status and isinstance(r.json()["detail"], str)


def test_oversize_image_is_413(monkeypatch):
    monkeypatch.setattr(adapter_routes, "MAX_IMAGE_BYTES", 16)
    assert client.post("/analyze", json={"image_b64": _b64(PNG)}).status_code == 413


def test_no_text_in_image_is_422_and_engine_failure_is_503(monkeypatch, tmp_path):
    monkeypatch.setattr(adapter_routes, "UPLOAD_DIR", str(tmp_path))

    def no_text(path):
        raise ValueError("No text detected in the image.")

    monkeypatch.setattr(scam_service, "process_image", no_text)
    r = client.post("/analyze", json={"image_b64": _b64(PNG)})
    assert r.status_code == 422 and "No text" in r.json()["detail"]

    def broken(path):
        raise RuntimeError("secret path /home/x and key AIza...")

    monkeypatch.setattr(scam_service, "process_image", broken)
    r = client.post("/analyze", json={"image_b64": _b64(PNG)})
    assert r.status_code == 503 and "AIza" not in r.text and "/home" not in r.text
    assert list(tmp_path.iterdir()) == []


# ---------- /before-you-buy ----------

def test_priya_earbuds_story():
    r = client.post("/before-you-buy", json={"product": "boAt earbuds", "price": 4000, "budget": 1800})
    assert r.status_code == 200
    body = r.json()
    assert set(body) == BUY_KEYS and all(set(p) == PICK_KEYS for p in body["picks"])
    assert body["picks"][0]["price"] == 1399 and body["saving"] == 2601
    assert body["picks"][0]["why"] == "65% cheaper than the ₹4,000 option"
    assert all(p["price"] < 4000 for p in body["picks"]) and len(body["picks"]) <= 3
    assert body["nudge"] == "₹4,000 = 25 canteen lunches, or 222% of your ₹1,800 budget"
    assert body["perks"]


def test_buy_without_budget_and_unknown_product():
    ok = client.post("/before-you-buy", json={"product": "laptop", "price": 65000}).json()
    assert ok["nudge"] == "₹65,000 = 406 canteen lunches" and ok["picks"] and ok["saving"] > 0
    none = client.post("/before-you-buy", json={"product": "gold plated spaceship", "price": 5000}).json()
    assert none["picks"] == [] and none["saving"] == 0 and none["perks"]


@pytest.mark.parametrize("payload", [
    {"product": "x", "price": 100}, {"product": "earbuds", "price": 0},
    {"product": "earbuds", "price": 2_000_000}, {"product": "earbuds"}, {"product": "earbuds", "price": 100, "budget": -5},
])
def test_buy_rejects_bad_input(payload):
    assert client.post("/before-you-buy", json=payload).status_code == 422


def test_live_deals_are_optional_and_fail_safe(monkeypatch):
    from app.services import deal_service
    monkeypatch.setenv("LIVE_DEALS", "true")
    monkeypatch.setattr(deal_service, "find_deals", lambda *a: {"deal_results": {"result_groups": {
        "verified_cheaper_deals": [{"name": "Sony X", "price": 900, "url": "https://www.amazon.in/dp/B0TEST", "store": "Amazon India"}]}}})
    body = client.post("/before-you-buy", json={"product": "earbuds", "price": 4000}).json()
    assert body["picks"][0] == {"name": "Sony X", "price": 900.0, "url": "https://www.amazon.in/dp/B0TEST",
                                "why": "Price verified on Amazon India just now", "source": "live", "approx": False}
    assert body["saving"] == 3100

    def boom(*a):
        raise RuntimeError("blocked")
    monkeypatch.setattr(deal_service, "find_deals", boom)
    body = client.post("/before-you-buy", json={"product": "earbuds", "price": 4000}).json()
    assert body["picks"][0]["price"] == 1399  # catalogue answer still returned


# ---------- unit: rules, scoring, helpers ----------

def test_rules_do_not_overlap_and_ignore_offers_to_pay_you():
    assert red_flags.find_spans("I can pay ₹1,500 for the design, half before delivery") == []
    assert red_flags.find_spans("We will pay you ₹5,000 per project") == []
    assert red_flags.find_spans("NSP never asks for your OTP, UPI PIN or to scan the QR code.") == []
    spans = red_flags.find_spans(PRIYA_SCAM)
    assert all(a.end <= b.start for a, b in zip(spans, spans[1:]))


def test_missing_full_stop_from_ocr_does_not_merge_pay_and_fee_highlights():
    text = "like YouTube videos and earn Rs 2,500 per day Pay Rs 499 registration fee to join."
    found = {s.type: text[s.start:s.end] for s in red_flags.find_spans(text)}
    assert found["unrealistic_pay"] == "Rs 2,500 per day"
    assert found["upfront_fee"] == "Pay Rs 499 registration fee"


def test_rules_score_is_noisy_or():
    assert red_flags.rules_score(set()) == 0
    assert red_flags.rules_score({"upfront_fee"}) == 65
    assert red_flags.rules_score({"upfront_fee", "urgency"}) == pytest.approx(70.2, abs=0.1)


def test_fusion_and_bands():
    assert analyze.fuse(None, 0, 0) == 0
    assert analyze.fuse(None, 93.8, 0) == 94
    assert analyze.fuse(97.4, 93.8, 15) == 100  # clamped
    assert analyze.fuse(24.23, 0, 0) < 35  # a genuine-looking message stays "safe"
    # a confident classifier with no visible red flag is capped below "likely a scam"
    assert 35 <= analyze.fuse(99.7, 0, 0) < 70
    # ...but one corroborating flag lets it through
    assert analyze.fuse(99.7, 15, 0) >= 70
    assert analyze.calibrate(50) < 0.5 < analyze.calibrate(95)
    assert [analyze.band_for(s) for s in (0, 34, 35, 69, 70, 100)] == ["safe", "safe", "caution", "caution", "scam", "scam"]


def test_domain_helpers():
    links = domain_age.find_links("mail hr@nimbus.com, see https://www.linkedin.com/jobs and earn-daily.xyz/join. Also bit.ly/x")
    assert [l.host for l in links] == ["earn-daily.xyz", "bit.ly"]  # email and trusted hosts skipped
    assert domain_age.domain_ages(["earn-daily.xyz", "unknown-site.top"]) == {"earn-daily.xyz": 9, "unknown-site.top": None}
    assert domain_age.domain_signal({"a.com": 400}) == 5.0 and domain_age.domain_signal({"a.com": None}) is None
    assert domain_age.domain_bump({"a.xyz": 29}) == 15 and domain_age.domain_bump({"a.xyz": 100}) == 8 and domain_age.domain_bump({"a.xyz": 200}) == 0


def test_rupee_formatting_uses_indian_grouping():
    assert [catalog.rupees(n) for n in (5, 999, 1399, 4000, 65000, 100000, 1234567)] == [
        "₹5", "₹999", "₹1,399", "₹4,000", "₹65,000", "₹1,00,000", "₹12,34,567"]


def test_safer_gigs_prefer_relevant_and_default_when_unrelated():
    assert catalog.safer_gigs("like youtube videos and earn")[0]["title"] in {
        "Social media marketing internship", "Video editing internship"}
    assert catalog.safer_gigs("zzzz")[0]["title"] == catalog.GIGS[0]["title"]
