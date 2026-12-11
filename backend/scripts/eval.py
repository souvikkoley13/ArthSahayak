"""Measure the checker on a labelled split: caught / missed / false alarms (owner: P2).

Usage (from backend/):
    python scripts/eval.py --split dev                 # in-process, no server needed (default)
    python scripts/eval.py --split test                # the FINAL number. Run once per release.
    python scripts/eval.py --split hard                # data/hard_cases.jsonl (hand-written)
    python scripts/eval.py --split dev --api http://localhost:8000      # through a running API
    python scripts/eval.py --split dev --api https://YOUR-API.onrender.com
    python scripts/eval.py --split dev --gate          # exit 1 if below the minimums (CI)
    python scripts/eval.py --sweep                     # re-tune weights from data/eval/results_dev.json

Files written (all under data/eval/):
    results_<split>.json   every message with its score and the 4 signals
    failures_<split>.csv   only the wrong ones: open this in a spreadsheet when tuning
    metrics_<split>.json   the summary; the deck and README numbers come from metrics_test.json

Rule of the project: tune on train/dev, NEVER on test. test.jsonl is read only to
report the number on the slide, after the code is frozen.
"""
import argparse
import csv
import json
import statistics
import sys
import time
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))  # so `from app...` works when run as a script

DATA = ROOT / "data"
OUT = DATA / "eval"
SPLITS = {
    "train": DATA / "dataset" / "train.jsonl",
    "dev": DATA / "dataset" / "dev.jsonl",
    "test": DATA / "dataset" / "test.jsonl",
    "hard": DATA / "hard_cases.jsonl",
    "seed": DATA / "eval_set.jsonl",
}
SCAM_AT = 70  # score >= 70 counts as "flagged as scam"
# CI gate on dev, rules-only (no API key in CI). Raise these as the rules improve; never lower them silently.
GATE = {"recall": 0.75, "false_alarm_rate": 0.02}


def load_split(name: str) -> list[dict]:
    path = SPLITS[name]
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


def report(rows: list[dict], threshold: int = SCAM_AT) -> dict:
    tp = sum(1 for r in rows if r["label"] == "scam" and r["score"] >= threshold)
    fn = sum(1 for r in rows if r["label"] == "scam" and r["score"] < threshold)
    fp = sum(1 for r in rows if r["label"] == "real" and r["score"] >= threshold)
    tn = sum(1 for r in rows if r["label"] == "real" and r["score"] < threshold)
    prec = tp / (tp + fp) if tp + fp else 0.0
    rec = tp / (tp + fn) if tp + fn else 0.0
    f1 = 2 * prec * rec / (prec + rec) if prec + rec else 0.0
    return {"caught": tp, "missed": fn, "false_alarms": fp, "correct_real": tn,
            "precision": round(prec, 3), "recall": round(rec, 3), "f1": round(f1, 3),
            "false_alarm_rate": round(fp / (fp + tn), 3) if fp + tn else 0.0}


def per_type(rows: list[dict]) -> dict:
    """For each dataset flag type: in how many scams did WE also flag that type?"""
    want, got = Counter(), Counter()
    for r in rows:
        for t in r.get("truth_flags", []):
            want[t] += 1
            got[t] += t in r["flags"]
    return {t: {"found": got[t], "of": want[t], "recall": round(got[t] / want[t], 2)} for t in sorted(want)}


def print_report(m: dict, n: int, split: str) -> None:
    print(f"\nSplit: {split}   messages: {n}   threshold: score >= {SCAM_AT} = scam")
    print("                 predicted scam   predicted not-scam")
    print(f"  actual scam    {m['caught']:>14}   {m['missed']:>18}")
    print(f"  actual real    {m['false_alarms']:>14}   {m['correct_real']:>18}")
    print(f"\nCaught {m['caught']} of {m['caught'] + m['missed']} scams (recall {m['recall']}), "
          f"{m['false_alarms']} false alarms (rate {m['false_alarm_rate']}). precision {m['precision']}  F1 {m['f1']}")


def _client(api: str | None):
    if api:
        import httpx
        return httpx.Client(base_url=api, timeout=40)
    from fastapi.testclient import TestClient
    from app.main import app
    return TestClient(app)


def run(split: str, api: str | None) -> dict:
    items = load_split(split)
    rows = []
    with _client(api) as client:
        for it in items:
            t0 = time.perf_counter()
            r = client.post("/analyze", json={"text": it["text"], "lang": "en"})
            r.raise_for_status()
            body = r.json()
            rows.append({"id": it["id"], "label": it["label"], "family": it.get("family"),
                         "score": body["score"], "band": body["band"], "mode": body["mode"],
                         "signals": body["signals"], "domains": body["domains"],
                         "flags": sorted({f["type"] for f in body["flags"]}),
                         "truth_flags": it.get("flag_types", []),
                         "seconds": round(time.perf_counter() - t0, 3), "text": it["text"]})
            print(f"{it['id']:>6} {it['label']:>5} -> {body['score']:>3} {body['band']:<8} {body['mode']}")
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"results_{split}.json").write_text(json.dumps(rows, ensure_ascii=False, indent=1), encoding="utf-8")
    m = report(rows)
    m["split"] = split
    m["messages"] = len(rows)
    m["modes"] = dict(Counter(r["mode"] for r in rows))
    m["bands"] = {lab: dict(Counter(r["band"] for r in rows if r["label"] == lab)) for lab in ("scam", "real")}
    m["per_flag_type"] = per_type(rows)
    secs = sorted(r["seconds"] for r in rows)
    m["seconds"] = {"median": statistics.median(secs), "p95": secs[int(0.95 * (len(secs) - 1))], "max": secs[-1]}
    print_report(m, len(rows), split)
    print("Per flag type (did we flag the same type as the label?):")
    for t, v in m["per_flag_type"].items():
        print(f"  {t:22} {v['found']:>4}/{v['of']:<4} {v['recall']:.2f}")
    print(f"Modes: {m['modes']}   seconds median {m['seconds']['median']} p95 {m['seconds']['p95']}")
    (OUT / f"metrics_{split}.json").write_text(json.dumps(m, indent=1), encoding="utf-8")
    with (OUT / f"failures_{split}.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["id", "family", "label", "score", "llm", "rules", "model", "domain", "flags", "truth_flags", "text"])
        for r in rows:
            if (r["label"] == "scam") != (r["score"] >= SCAM_AT):
                s = r["signals"]
                w.writerow([r["id"], r["family"], r["label"], r["score"], s["llm"], s["rules"], s.get("model"),
                            s["domain"], "|".join(r["flags"]), "|".join(r["truth_flags"]), r["text"]])
    print(f"Wrote data/eval/metrics_{split}.json and failures_{split}.csv")
    return m


def sweep() -> None:
    """Re-score saved dev results with other weights. Uses dev only, never test."""
    from app.schemas import DomainInfo
    from app.scoring import fuse

    rows = json.loads((OUT / "results_dev.json").read_text(encoding="utf-8"))
    has_llm = all(r["signals"]["llm"] is not None for r in rows)
    print("LLM signal present" if has_llm else "No LLM signal in these results: only W_MODEL is swept.")
    best = None
    for w_llm in ([i / 10 for i in range(0, 11)] if has_llm else [0.7]):
        for w_model in [i / 10 for i in range(0, 8)]:
            scored = [{**r, "score": fuse(r["signals"]["llm"], r["signals"]["rules"],
                                          [DomainInfo(**d) for d in r["domains"]], w_llm=w_llm,
                                          model=r["signals"].get("model"), w_model=w_model)} for r in rows]
            m = report(scored)
            print(f"W_LLM={w_llm:.1f} W_MODEL={w_model:.1f}  caught={m['caught']:>3} missed={m['missed']:>3} "
                  f"false_alarms={m['false_alarms']:>3}  F1={m['f1']}")
            key = (-m["false_alarms"], m["f1"])  # fewest false alarms first, then best F1
            if best is None or key > best[0]:
                best = (key, w_llm, w_model)
    print(f"\nBest on dev: W_LLM={best[1]:.1f} W_MODEL={best[2]:.1f}. Put them in app/scoring.py, "
          f"rerun --split dev, and paste both summaries in your PR.")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--split", default="dev", choices=sorted(SPLITS))
    ap.add_argument("--api", default=None, help="URL of a running API; default runs the app in-process")
    ap.add_argument("--sweep", action="store_true")
    ap.add_argument("--gate", action="store_true", help="exit 1 if recall or false-alarm rate miss GATE")
    a = ap.parse_args()
    if a.sweep:
        sweep()
        return 0
    m = run(a.split, a.api.rstrip("/") if a.api else None)
    if a.gate:
        ok = m["recall"] >= GATE["recall"] and m["false_alarm_rate"] <= GATE["false_alarm_rate"]
        print(f"GATE {'PASSED' if ok else 'FAILED'}: need recall >= {GATE['recall']} and "
              f"false-alarm rate <= {GATE['false_alarm_rate']}")
        return 0 if ok else 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
