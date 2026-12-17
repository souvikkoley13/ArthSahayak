"""The Gemini circuit breaker: after repeated failures the AI-backed features skip Gemini at once instead of making every
request wait out the model's timeout, then try again by themselves. Gemini is faked; nothing here touches the network."""
import sys
import types

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import breaker as breaker_module
from app.services import product_ai
from app.services.breaker import Breaker

client = TestClient(app)


class FakeClock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


@pytest.fixture
def clock(monkeypatch):
    c = FakeClock()
    monkeypatch.setattr(breaker_module.time, "monotonic", c)
    return c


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
    monkeypatch.setenv("BUY_AI", "true")
    monkeypatch.setenv("DIARY_AI", "true")
    return fake


# ---------- the breaker itself ----------

def test_opens_after_the_configured_failures_and_closes_after_the_cooldown(clock):
    b = Breaker("t", fails=2, cooldown_s=30)
    assert b.allow()
    b.failure()
    assert b.allow()  # one failure is not an outage
    b.failure()
    assert not b.allow()
    clock.now += 29
    assert not b.allow()
    clock.now += 2
    assert b.allow()  # it tries again by itself


def test_a_success_resets_the_count(clock):
    b = Breaker("t", fails=2, cooldown_s=30)
    b.failure()
    b.success()
    b.failure()
    assert b.allow()  # the earlier failure no longer counts


def test_a_reopened_breaker_needs_fresh_failures(clock):
    b = Breaker("t", fails=2, cooldown_s=10)
    b.failure(), b.failure()
    clock.now += 11
    assert b.allow()
    b.failure()
    assert b.allow()  # one new failure is not enough
    b.failure()
    assert not b.allow()


# ---------- the features ----------

def test_before_you_buy_ai_skips_gemini_once_it_keeps_failing(flaky):
    for _ in range(2):
        assert product_ai.ask("vivo T4x", 18000, None, 17000) is None
    calls = flaky.calls
    assert calls >= 2  # it really tried, with the fallback model too
    assert product_ai.ask("vivo T4x", 18000, None, 17000) is None
    assert flaky.calls == calls  # the third question never reached Gemini

def test_the_buy_route_still_answers_from_the_offline_catalogue_while_gemini_is_down(flaky):
    for _ in range(3):
        r = client.post("/before-you-buy", json={"product": "boAt earbuds", "price": 4000, "budget": 1800})
        assert r.status_code == 200 and r.json()["picks"]
