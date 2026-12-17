import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import os

# Tests never call the real Gemini for "Before you buy": they pass fake answers in explicitly.
os.environ["BUY_AI"] = "false"


import pytest


@pytest.fixture(autouse=True)
def _fresh_breakers():
    """Gemini failures faked by one test must not make the next test skip Gemini."""
    from app.services import breaker

    breaker.reset_all()
    yield
    breaker.reset_all()
