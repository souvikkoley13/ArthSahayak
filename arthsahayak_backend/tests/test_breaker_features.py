"""The Gemini breaker on the screenshot reader and the diary parser (the Before-you-buy AI is covered in test_breaker.py).
Gemini is faked; nothing here touches the network."""
import sys
import types

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import product_reader, spend_parser

client = TestClient(app)


class FlakyGemini:
    """A Gemini client whose every call fails like a 503, counting the calls."""

    def __init__(self):
        self.calls = 0
        self.models = self

    def generate_content(self, **kwargs):
        self.calls += 1
        raise RuntimeError("503 UNAVAILABLE: This model is currently experiencing high demand")


@pytest.fixture
def flaky(monkeypatch):
    fake = FlakyGemini()
    monkeypatch.setitem(sys.modules, "classifier_model", types.SimpleNamespace(_get_gemini_client=lambda: fake))
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.setenv("DIARY_AI", "true")
    return fake


def test_the_screenshot_reader_fails_fast_while_cooling_off(flaky):
    for _ in range(2):
        with pytest.raises(RuntimeError, match="unavailable"):
            product_reader.read(b"\x89PNG", "image/png")
    calls = flaky.calls
    with pytest.raises(RuntimeError, match="cooling off"):
        product_reader.read(b"\x89PNG", "image/png")
    assert flaky.calls == calls

def test_the_read_product_route_answers_503_with_a_friendly_message_while_cooling_off(flaky):
    import base64

    png = base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"\x00" * 64).decode()
    for _ in range(3):
        r = client.post("/read-product", json={"image_b64": png})
        assert r.status_code == 503
        assert "Type the product and price instead" in r.json()["detail"]

def test_the_diary_keeps_its_rule_entries_while_gemini_is_down(flaky):
    for _ in range(3):
        out = spend_parser.parse("chai 20, canteen thali nabbe rupaye", spend_parser.date(2026, 12, 16))
        assert [e["item"] for e in out["entries"]] == ["chai"]  # the rules' answer always goes out
        assert out["unparsed"] == ["canteen thali nabbe rupaye"]  # and the leftover is handed back to the student
    assert flaky.calls == 2  # the third parse skipped Gemini

def test_a_model_saying_not_a_product_is_not_an_outage(monkeypatch):
    class NotAProduct:
        models = None

        def __init__(self):
            self.models = self

        def generate_content(self, **kwargs):
            return types.SimpleNamespace(text='{"is_product": false}')

    fake = NotAProduct()
    monkeypatch.setitem(sys.modules, "classifier_model", types.SimpleNamespace(_get_gemini_client=lambda: fake))
    for _ in range(4):
        assert product_reader.read(b"\x89PNG", "image/png") is None  # never trips the breaker
