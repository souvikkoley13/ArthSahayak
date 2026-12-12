"""The learned classifier signal (owner: P2). Run after scripts/train_classifier.py."""
import json
from pathlib import Path

import numpy as np
import pytest

from app import classifier

DS = Path(__file__).resolve().parent.parent / "data" / "dataset"


@pytest.fixture(scope="module", autouse=True)
def model():
    if not classifier.load():
        pytest.fail("data/model/clf.npz missing: run `python scripts/train_classifier.py`")


def test_predict_is_a_0_to_100_integer():
    s = classifier.predict("Earn ₹2,500 per day liking videos, pay ₹499 to join on Telegram")
    assert isinstance(s, int) and 0 <= s <= 100


def test_ranks_dev_well():
    """AUC on dev: how often a random scam scores above a random real message."""
    rows = [json.loads(l) for l in (DS / "dev.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
    s = np.array([classifier.predict(r["text"]) for r in rows], dtype=float)
    y = np.array([r["label"] == "scam" for r in rows])
    pos, neg = s[y], s[~y]
    auc = float((pos[:, None] > neg[None, :]).mean() + 0.5 * (pos[:, None] == neg[None, :]).mean())
    assert auc >= 0.90, auc


def test_missing_model_means_no_signal(tmp_path, monkeypatch):
    monkeypatch.setattr(classifier, "_w", None)
    assert classifier.load(tmp_path / "nope.npz") is False
    monkeypatch.setattr(classifier, "MODEL_FILE", tmp_path / "nope.npz")
    assert classifier.predict("anything") is None
    classifier.load()  # restore for other tests
