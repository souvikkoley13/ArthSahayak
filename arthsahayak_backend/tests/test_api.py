from fastapi.testclient import TestClient

from app.api import deal_routes, scam_routes
from app.main import app
from app.services import scam_service

client = TestClient(app)


def test_root_redirects_to_docs():
    response = client.get("/", follow_redirects=False)
    assert response.status_code == 307
    assert response.headers["location"] == "/docs"


def test_health():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_scam_text_success(monkeypatch):
    monkeypatch.setattr(
        scam_service,
        "predict_text",
        lambda message: {
            "prediction": "SCAM",
            "scam_probability": 98.2,
            "risk": "VERY HIGH",
            "reasoning": "Urgency and a credential request were detected.",
            "signals": ["urgency", "credential request"],
        },
    )
    response = client.post("/api/scam/text", json={"message": "Suspicious message"})
    assert response.status_code == 200
    assert response.json()["prediction"] == "SCAM"
    assert response.json()["scam_probability"] == 98.2
    assert response.json()["reasoning"]
    assert response.json()["signals"] == ["urgency", "credential request"]


def test_scam_text_rejects_empty():
    response = client.post("/api/scam/text", json={"message": "  "})
    assert response.status_code == 422


def test_scam_image_success_includes_reasoning(monkeypatch, tmp_path):
    monkeypatch.setattr(scam_routes, "UPLOAD_DIR", str(tmp_path))
    monkeypatch.setattr(
        scam_service,
        "process_image",
        lambda image_path: {
            "original_text": "Suspicious message",
            "cleaned_text": "Suspicious message",
            "translated_text": "Suspicious message",
            "prediction": "SCAM",
            "scam_probability": 91.0,
            "risk": "VERY HIGH",
            "reasoning": "A suspicious indicator was detected.",
            "signals": ["urgency"],
        },
    )

    response = client.post(
        "/api/scam/image",
        files={"file": ("message.png", b"\x89PNG\r\n\x1a\n", "image/png")},
    )

    assert response.status_code == 200
    assert response.json()["reasoning"] == "A suspicious indicator was detected."
    assert response.json()["signals"] == ["urgency"]


def test_deals_no_better_deals(monkeypatch):
    monkeypatch.setattr(
        deal_routes,
        "find_deals",
        lambda *args: {
            "product_analysis": {"product_name": "Demo product"},
            "original_price": 1000,
            "budget": 800,
            "deal_results": {
                "status": "no_verifiable_listings",
                "verified_at": "2026-01-01T00:00:00+00:00",
                "result_groups": {"verified_cheaper_deals": [], "could_not_check": []},
            },
        },
    )
    response = client.post(
        "/api/deals/search",
        json={"product": "Demo product", "found_price": 1000, "budget": 800},
    )
    assert response.status_code == 200
    assert response.json()["message"] == "No better deals found yet."
    assert response.json()["deals"] == []
    assert response.json()["suggested_websites"] == []
    assert response.json()["success"] is True
    assert response.json()["product_analysis"] == {"product_name": "Demo product"}
    assert response.json()["original_price"] == 1000
    assert response.json()["budget"] == 800
    assert response.json()["status"] == "no_verifiable_listings"
    assert response.json()["verified_at"] == "2026-01-01T00:00:00+00:00"
    assert response.json()["cache"] == {}
    assert response.json()["diagnostics"]["could_not_check"] == []


def test_deals_include_only_unique_product_listing_suggestions(monkeypatch):
    could_not_check = [
        {
            "store": "Amazon India",
            "url": "https://www.amazon.in/dp/B00TEST123",
            "code": "blocked",
            "reason": "internal blocked diagnostic",
        },
        {
            "store": "Amazon India",
            "url": "https://www.amazon.in/dp/B00TEST123?utm_source=search",
            "code": "blocked",
            "reason": "internal blocked diagnostic",
        },
        {
            "store": "Flipkart",
            "url": "https://www.flipkart.com/sample-product/p/itm12345",
            "code": "no_price",
            "reason": "internal no-price diagnostic",
        },
        {
            "store": "Amazon India",
            "url": "not a url",
            "code": "blocked",
        },
        {
            "store": "Search engine",
            "url": "https://www.google.com/search?q=product",
            "code": "blocked",
        },
        {
            "store": "Amazon India",
            "url": "https://www.amazon.in/s?k=product",
            "code": "no_price",
        },
        {
            "store": "Amazon India",
            "url": "https://www.amazon.in/dp/B00TEST123",
            "code": "robots",
        },
    ]
    monkeypatch.setattr(
        deal_routes,
        "find_deals",
        lambda *args: {
            "deal_results": {
                "result_groups": {
                    "verified_cheaper_deals": [],
                    "could_not_check": could_not_check,
                }
            }
        },
    )

    response = client.post(
        "/api/deals/search",
        json={"product": "Demo product", "found_price": 1000, "budget": 800},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["suggested_websites"] == [
        {
            "store": "Amazon India",
            "url": "https://www.amazon.in/dp/B00TEST123",
            "reason": "We couldn't automatically access this listing. You can check it manually.",
        },
        {
            "store": "Flipkart",
            "url": "https://www.flipkart.com/sample-product/p/itm12345",
            "reason": "We found this product page but couldn't verify its current price. Check it manually.",
        },
    ]
    assert body["diagnostics"]["could_not_check"] == could_not_check
    assert body["message"] == "No better deals found yet."
    assert body["deals"] == []


def test_deals_validation():
    response = client.post(
        "/api/deals/search",
        json={"product": "x", "found_price": -1, "budget": 0},
    )
    assert response.status_code == 422
