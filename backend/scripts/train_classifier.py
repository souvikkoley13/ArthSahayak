"""Train and calibrate the logistic-regression signal (owner: P2).

Usage (from backend/, after scripts/prepare_dataset.py):
    python scripts/train_classifier.py
1. trains on train.jsonl for a few settings,
2. picks the setting with the best AUC on dev.jsonl (ranking quality),
3. calibrates that model's scores on dev.jsonl (so 70 really means "likely scam"),
4. saves data/model/clf.npz.
NEVER reads test.jsonl: only scripts/eval.py reads it, once, for the final number.
"""
import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app.classifier import MODEL_FILE, calibrate, fit  # noqa: E402
from app.embed import embed_many  # noqa: E402

DS = ROOT / "data" / "dataset"


def load(name: str) -> tuple[np.ndarray, np.ndarray]:
    rows = [json.loads(l) for l in (DS / f"{name}.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
    return embed_many([r["text"] for r in rows]), np.array([r["label"] == "scam" for r in rows], dtype=np.float32)


def auc(score: np.ndarray, y: np.ndarray) -> float:
    """Probability that a random scam scores above a random real message."""
    order = np.argsort(score)
    rank = np.empty(len(score))
    rank[order] = np.arange(len(score))
    pos = y > 0.5
    return float((rank[pos].mean() - (pos.sum() - 1) / 2) / (~pos).sum())


def main() -> None:
    xtr, ytr = load("train")
    xdv, ydv = load("dev")
    best = None
    for l2 in [1e-3, 1e-2, 1e-1]:
        for epochs in [50, 200, 400]:
            w, b = fit(xtr, ytr, l2=l2, epochs=epochs)
            a = auc(xdv @ w + b, ydv)
            print(f"l2={l2:<6} epochs={epochs:<4} dev AUC {a:.3f}")
            if best is None or a > best[0]:
                best = (a, l2, epochs, w, b)
    a, l2, epochs, w, b = best
    cal_a, cal_c = calibrate(xdv @ w + b, ydv)
    p = 1 / (1 + np.exp(-(cal_a * (xdv @ w + b) + cal_c)))
    acc = float(((p >= 0.5) == (ydv > 0.5)).mean())
    MODEL_FILE.parent.mkdir(parents=True, exist_ok=True)
    np.savez(MODEL_FILE, w=w, b=np.float32(b), cal_a=np.float32(cal_a), cal_c=np.float32(cal_c),
             l2=np.float32(l2), epochs=np.int32(epochs))
    print(f"Best: l2={l2} epochs={epochs} dev AUC {a:.3f}; after calibration dev accuracy {acc:.3f}")
    print(f"Saved {MODEL_FILE.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
