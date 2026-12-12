"""Validate, clean and split the 1,000-message dataset (owner: P2).

Usage (from arthsahayak_backend/):
    python scripts/prepare_dataset.py            # writes data/dataset/{train,dev,test}.jsonl
    python scripts/prepare_dataset.py --check    # only validate, write nothing (CI uses this)

Why this script exists
- The raw file is templated: ~1,000 messages come from about 50 "families"
  (same sentence, different company, amount or college). A random split would put
  near-copies of the same message in train AND test, and every number we report
  would be inflated. So we cluster near-duplicates and split by FAMILY.
- Placeholders leak the label: "[Student Name]" appears only in real messages and
  "XXXXXXXXXX" only in scams. A model (or a rule) could learn the placeholder
  instead of the scam. We replace them with realistic values, deterministically.
- Output is deterministic (fixed seed), so everyone gets byte-identical files.
"""
import argparse
import hashlib
import json
import random
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "data" / "eval"
RAW = ROOT / "raw" / "indian_student_scam_dataset_1000.jsonl"
OUT = ROOT / "dataset"

REQUIRED = {"id": str, "text": str, "label": str, "risk_score": int, "flag_types": list,
            "explanation_en": str, "explanation_hinglish": str}
LABELS = {"scam", "real"}
FLAG_TYPES = {"upfront_fee", "unrealistic_pay", "off_platform_contact", "urgency", "upi_collect",
              "short_link", "suspicious_link", "no_interview", "task_scam", "impersonation",
              "personal_data"}
SPLIT = {"train": 0.6, "dev": 0.2, "test": 0.2}
SEED = 2026
JACCARD = 0.5  # two messages with >= 50% shared words are the same family

NAMES = ["Priya", "Rahul", "Ananya", "Arjun", "Sneha", "Vikram", "Aisha", "Rohan", "Kavya", "Aditya",
         "Meera", "Karan", "Ishita", "Siddharth", "Pooja", "Nikhil", "Riya", "Aman", "Tanvi", "Harsh"]


def validate(rows: list[dict]) -> list[str]:
    errors, seen = [], set()
    for i, r in enumerate(rows, 1):
        for k, t in REQUIRED.items():
            if not isinstance(r.get(k), t):
                errors.append(f"line {i}: field {k!r} missing or not {t.__name__}")
        if r.get("label") not in LABELS:
            errors.append(f"line {i}: label {r.get('label')!r} is not scam/real")
        if r.get("id") in seen:
            errors.append(f"line {i}: duplicate id {r.get('id')}")
        seen.add(r.get("id"))
        bad = set(r.get("flag_types", [])) - FLAG_TYPES
        if bad:
            errors.append(f"line {i}: unknown flag types {sorted(bad)}")
        if r.get("label") == "real" and r.get("flag_types"):
            errors.append(f"line {i}: a real message must have no flag_types")
        s = r.get("risk_score", -1)
        if not 0 <= s <= 100:
            errors.append(f"line {i}: risk_score {s} outside 0-100")
    return errors


def _stable_int(s: str) -> int:
    return int(hashlib.sha256(s.encode()).hexdigest()[:8], 16)


def scrub(r: dict) -> dict:
    """Replace label-leaking placeholders with realistic, deterministic values."""
    t = r["text"]
    h = _stable_int(r["id"])
    t = t.replace("[Student Name]", NAMES[h % len(NAMES)])
    # 91XXXXXXXXXX or XXXXXXXXXX -> a plausible 10-digit mobile number
    t = re.sub(r"X{6,}", lambda m: str(9 * 10**9 + h % 10**9)[: len(m.group())], t)
    return {**r, "text": t}


def _words(t: str) -> set[str]:
    return set(re.findall(r"[a-z]{3,}", t.lower()))


def families(rows: list[dict]) -> list[int]:
    """Union-find over same-label pairs with word Jaccard >= JACCARD. Returns a family id per row."""
    parent = list(range(len(rows)))

    def find(x: int) -> int:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    words = [_words(r["text"]) for r in rows]
    for i in range(len(rows)):
        for j in range(i + 1, len(rows)):
            if rows[i]["label"] != rows[j]["label"]:
                continue
            a, b = words[i], words[j]
            if a and len(a & b) / len(a | b) >= JACCARD:
                parent[find(i)] = find(j)
    return [find(i) for i in range(len(rows))]


def split(rows: list[dict], fam: list[int]) -> dict[str, list[dict]]:
    """Assign whole families to train/dev/test, separately per label, aiming at 60/20/20 of messages."""
    out = {k: [] for k in SPLIT}
    rng = random.Random(SEED)
    for label in sorted(LABELS):
        groups = defaultdict(list)
        for r, f in zip(rows, fam):
            if r["label"] == label:
                groups[f].append(r)
        order = sorted(groups.values(), key=lambda g: (-len(g), g[0]["id"]))
        rng.shuffle(order)
        total = sum(len(g) for g in order)
        filled = {k: 0 for k in SPLIT}
        for g in order:
            # put the family where we are furthest below target
            k = min(SPLIT, key=lambda s: filled[s] / (SPLIT[s] * total))
            out[k].extend(g)
            filled[k] += len(g)
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true", help="validate only")
    ap.add_argument("--raw", default=str(RAW))
    a = ap.parse_args()

    rows = [json.loads(line) for line in Path(a.raw).read_text(encoding="utf-8").splitlines() if line.strip()]
    errors = validate(rows)
    if errors:
        print("\n".join(errors[:50]))
        print(f"FAILED: {len(errors)} problems in {a.raw}")
        return 1
    print(f"OK: {len(rows)} rows, labels {dict(Counter(r['label'] for r in rows))}")
    if a.check:
        return 0

    rows = [scrub(r) for r in rows]
    fam = families(rows)
    for r, f in zip(rows, fam):
        r["family"] = f"{r['label'][0]}{f:04d}"
    parts = split(rows, fam)
    OUT.mkdir(parents=True, exist_ok=True)
    for name, part in parts.items():
        part.sort(key=lambda r: r["id"])
        with (OUT / f"{name}.jsonl").open("w", encoding="utf-8", newline="\n") as fh:
            for r in part:
                fh.write(json.dumps(r, ensure_ascii=False) + "\n")
        c = Counter(r["label"] for r in part)
        print(f"{name:5}: {len(part):4} messages  scam {c['scam']:3}  real {c['real']:3}  "
              f"families {len({r['family'] for r in part})}")
    print(f"Families in total: {len(set(fam))}. Wrote {OUT.relative_to(ROOT)}/")
    return 0


if __name__ == "__main__":
    sys.exit(main())
