"""Reproduce the score-fusion calibration and the evaluation numbers quoted in the README.

    python scripts/calibrate_fusion.py                 # fit on train, report train / dev / hard
    python scripts/calibrate_fusion.py --split test    # final numbers: run ONCE, after the code is frozen

It runs the REAL saved classifier on our labelled messages (backend/data/dataset/*.jsonl and
backend/data/hard_cases.jsonl), fits the Platt scaling constants (PLATT_A, PLATT_B in
app/services/analyze.py) on the TRAIN split only, then reports the fused score exactly as the
API computes it (classifier + red-flag rules; WHOIS off, no domain bump).
Rule of the project: train = fit, dev = tune, test = final numbers once, hard = honest check.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import sys
from pathlib import Path

os.environ.setdefault("WHOIS_LIVE", "false")
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import numpy as np  # noqa: E402
from sklearn.linear_model import LogisticRegression  # noqa: E402

import classifier_model  # noqa: E402
from app.services import analyze, red_flags  # noqa: E402

DATA = ROOT.parent / "backend" / "data"
FILES = {"train": DATA / "dataset" / "train.jsonl", "dev": DATA / "dataset" / "dev.jsonl",
         "test": DATA / "dataset" / "test.jsonl", "hard": DATA / "hard_cases.jsonl"}


def load(name: str):
    rows = []
    for line in FILES[name].read_text(encoding="utf-8").splitlines():
        r = json.loads(line)
        model = classifier_model.predict_scam(r["text"])["scam_probability"]
        rules = red_flags.rules_score({s.type for s in red_flags.find_spans(r["text"])})
        rows.append((str(r["label"]).lower() in ("scam", "1"), model, rules))
    return rows


def report(name: str, rows, score_fn):
    out = [f"{name:6} n={len(rows)}"]
    for label, th in (("scam>=70", 70), ("caution+>=35", 35)):
        pos = [r for r in rows if r[0]]
        neg = [r for r in rows if not r[0]]
        caught = sum(1 for r in pos if score_fn(r) >= th)
        false = sum(1 for r in neg if score_fn(r) >= th)
        out.append(f"{label}: caught {caught}/{len(pos)}, false alarms {false}/{len(neg)}")
    print("  ".join(out))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--split", choices=["test"], help="also report the test split (run once, frozen code)")
    args = ap.parse_args()

    data = {name: load(name) for name in ("train", "dev", "hard") + (("test",) if args.split else ())}

    y = np.array([r[0] for r in data["train"]], int)
    p = np.clip(np.array([r[1] for r in data["train"]]) / 100, 1e-4, 1 - 1e-4)
    fit = LogisticRegression(C=1e6).fit(np.log(p / (1 - p)).reshape(-1, 1), y)
    print(f"Platt fit on train: A={fit.coef_[0][0]:.4f} B={fit.intercept_[0]:.4f} "
          f"(in code: A={analyze.PLATT_A} B={analyze.PLATT_B})")

    print("\nclassifier alone (raw probability):")
    for name, rows in data.items():
        report(name, rows, lambda r: r[1])
    print("\nrules alone:")
    for name, rows in data.items():
        report(name, rows, lambda r: r[2])
    print("\nfused score as served by /analyze:")
    for name, rows in data.items():
        report(name, rows, lambda r: analyze.fuse(r[1], r[2], 0))


if __name__ == "__main__":
    main()
