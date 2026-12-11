"""Dataset tests (owner: P2). Prove the data is valid, split correctly and not leaking.

Run: pytest -q tests/test_dataset.py
These read data/raw/ and data/dataset/; run scripts/prepare_dataset.py first.
"""
import json
from collections import Counter
from pathlib import Path

import pytest

from app.rules import RULES
from scripts.prepare_dataset import FLAG_TYPES, RAW, validate

DS = Path(__file__).resolve().parent.parent / "data" / "dataset"
SPLITS = ("train", "dev", "test")


def read(path: Path) -> list[dict]:
    return [json.loads(l) for l in path.read_text(encoding="utf-8").splitlines() if l.strip()]


@pytest.fixture(scope="module")
def parts() -> dict[str, list[dict]]:
    missing = [s for s in SPLITS if not (DS / f"{s}.jsonl").exists()]
    if missing:
        pytest.fail(f"Missing {missing}: run `python scripts/prepare_dataset.py` from backend/")
    return {s: read(DS / f"{s}.jsonl") for s in SPLITS}


def test_raw_file_is_valid():
    rows = read(RAW)
    assert len(rows) == 1000
    assert validate(rows) == []


def test_splits_cover_every_row_exactly_once(parts):
    ids = [r["id"] for p in parts.values() for r in p]
    assert len(ids) == len(set(ids)) == 1000


def test_no_family_crosses_splits(parts):
    """Near-copies of a message must all sit in ONE split, or test numbers are inflated."""
    where: dict[str, set] = {}
    for name, p in parts.items():
        for r in p:
            where.setdefault(r["family"], set()).add(name)
    leaks = {f: s for f, s in where.items() if len(s) > 1}
    assert not leaks, f"families in more than one split: {leaks}"


def test_each_split_has_both_labels_roughly_balanced(parts):
    for name, p in parts.items():
        c = Counter(r["label"] for r in p)
        share = c["scam"] / len(p)
        assert 0.35 <= share <= 0.65, f"{name}: scam share {share:.2f}"


def test_split_sizes_are_close_to_60_20_20(parts):
    n = {k: len(v) for k, v in parts.items()}
    assert 0.5 <= n["train"] / 1000 <= 0.7
    assert 0.12 <= n["dev"] / 1000 <= 0.3
    assert 0.12 <= n["test"] / 1000 <= 0.3


def test_label_leaking_placeholders_are_gone(parts):
    for p in parts.values():
        for r in p:
            assert "[Student Name]" not in r["text"], r["id"]
            assert "XXXX" not in r["text"], r["id"]


def test_rule_types_use_the_dataset_vocabulary():
    """Rule names must equal dataset flag types, or per-type recall can't be measured."""
    assert {r.type for r in RULES} == FLAG_TYPES


def test_hard_cases_file_is_valid():
    rows = read(DS.parent / "hard_cases.jsonl")
    assert len(rows) >= 20
    assert {r["label"] for r in rows} == {"scam", "real"}
    for r in rows:
        assert set(r["flag_types"]) <= FLAG_TYPES, r["id"]
        assert (r["label"] == "real") == (r["flag_types"] == []), r["id"]
