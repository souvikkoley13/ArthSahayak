"""A tiny circuit breaker for the Gemini-backed features (Before-you-buy AI, screenshot reader, diary leftovers).

Why: Gemini's free tier has bad minutes (503 "high demand", 504 timeouts, 429 bursts). Without this, every request keeps
waiting out the model's timeout (up to 13 s on Before you buy) before the offline answer goes out, so a demo feels broken
exactly when Gemini is. After `FAILS` failures in a row the breaker opens for `COOLDOWN_S` seconds: the feature skips
Gemini at once (the offline answer, or a quick "type it instead"), then tries again, so it recovers by itself.

Only real failures count (timeouts, 5xx, quota). A model saying "that is not a product" is a success.
"""
from __future__ import annotations

import os
import threading
import time

_REGISTRY: list["Breaker"] = []


class Breaker:
    def __init__(self, name: str, fails: int | None = None, cooldown_s: float | None = None):
        self.name = name
        self.fails = fails if fails is not None else int(os.getenv("GEMINI_BREAKER_FAILS", "2"))
        self.cooldown_s = cooldown_s if cooldown_s is not None else float(os.getenv("GEMINI_BREAKER_COOLDOWN_S", "45"))
        self._failures = 0
        self._open_until = 0.0
        self._lock = threading.Lock()
        _REGISTRY.append(self)

    def allow(self) -> bool:
        """False while the breaker is open (skip Gemini now)."""
        with self._lock:
            return time.monotonic() >= self._open_until

    def success(self) -> None:
        with self._lock:
            self._failures = 0
            self._open_until = 0.0

    def failure(self) -> None:
        with self._lock:
            self._failures += 1
            if self._failures >= self.fails:
                self._failures = 0
                self._open_until = time.monotonic() + self.cooldown_s

    def reset(self) -> None:
        self.success()


def reset_all() -> None:
    """For tests: forget every failure so one test cannot slow down the next."""
    for b in _REGISTRY:
        b.reset()
