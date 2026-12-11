"""A small scam classifier learned from our labelled dataset (owner: P2).

Features: the same hashed word + trigram vectors as embed.py (no download, no key).
Model:    logistic regression, trained by scripts/train_classifier.py on
          data/dataset/train.jsonl only; settings picked on dev.jsonl, then the
          raw score is CALIBRATED on dev (Platt scaling: one more tiny logistic fit).
          Calibration matters: dev messages come from message families the model never
          saw, so uncalibrated it ranks well (AUC ~0.97) but calls almost everything a scam.
Output:   probability of scam as 0-100, or None if the model file is missing
          (the API then simply works without this signal).

Why have it at all, next to an LLM? It is instant, free, works when the LLM is
down, and it is the part of the score that is literally learned from the data.
"""
from pathlib import Path

import numpy as np

from .config import DATA_DIR
from .embed import embed

MODEL_FILE = DATA_DIR / "model" / "clf.npz"
_w: np.ndarray | None = None
_b: float = 0.0
_a: float = 1.0  # calibration slope
_c: float = 0.0  # calibration intercept


def load(path: Path | None = None) -> bool:
    global _w, _b, _a, _c
    path = path or MODEL_FILE  # read at call time, so tests can point it elsewhere
    if not path.exists():
        _w = None
        return False
    z = np.load(path)
    _w, _b = z["w"].astype(np.float32), float(z["b"])
    _a, _c = float(z["cal_a"]), float(z["cal_c"])
    return True


def predict(text: str) -> int | None:
    if _w is None and not load():
        return None
    raw = float(embed(text) @ _w + _b)
    p = 1.0 / (1.0 + np.exp(-(_a * raw + _c)))
    return int(round(100 * float(p)))


def fit(x: np.ndarray, y: np.ndarray, l2: float = 1e-3, lr: float = 0.5, epochs: int = 400) -> tuple[np.ndarray, float]:
    """Plain batch gradient descent. x: (n, DIM) float32, y: (n,) 0/1. Deterministic."""
    w = np.zeros(x.shape[1], dtype=np.float32)
    b = 0.0
    n = len(y)
    for _ in range(epochs):
        p = 1.0 / (1.0 + np.exp(-(x @ w + b)))
        g = p - y
        w -= lr * ((x.T @ g) / n + l2 * w)
        b -= lr * float(g.mean())
    return w, b


def calibrate(raw: np.ndarray, y: np.ndarray, epochs: int = 3000, lr: float = 0.1) -> tuple[float, float]:
    """Platt scaling: fit p = sigmoid(a * raw + c) on held-out (dev) scores."""
    a, c = 1.0, 0.0
    for _ in range(epochs):
        p = 1.0 / (1.0 + np.exp(-(a * raw + c)))
        g = p - y
        a -= lr * float((g * raw).mean())
        c -= lr * float(g.mean())
    return a, c
