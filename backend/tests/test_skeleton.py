"""Skeleton smoke test (owner: P2). Passes on the stubs AND on the finished app."""
from fastapi.testclient import TestClient

from app.main import app
from app.schemas import AnalyzeResponse

client = TestClient(app)


def test_health_answers():
    assert client.get("/health").json()["ok"] is True


def test_analyze_returns_a_valid_contract_shape():
    r = client.post("/analyze", json={"text": "hello", "lang": "en"})
    assert r.status_code == 200
    AnalyzeResponse(**r.json())
