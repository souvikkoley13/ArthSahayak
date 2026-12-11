"""End-to-end quality gate (owner: P2): the whole /analyze pipeline on dev, in-process.

This is the test that tells you "the code works AND uses the dataset correctly":
it goes through FastAPI, rules, classifier and fusion exactly like a real request.
It runs with whatever is in backend/.env: in CI there is no key, so it checks rules-only mode.
"""
from scripts import eval as ev


def test_dev_split_meets_the_gate(tmp_path, monkeypatch):
    monkeypatch.setattr(ev, "OUT", tmp_path)  # don't overwrite your real eval files
    m = ev.run("dev", api=None)
    assert m["recall"] >= ev.GATE["recall"], m
    assert m["false_alarm_rate"] <= ev.GATE["false_alarm_rate"], m
    assert (tmp_path / "metrics_dev.json").exists()


def test_report_math():
    rows = [{"label": "scam", "score": 90}, {"label": "scam", "score": 10},
            {"label": "real", "score": 80}, {"label": "real", "score": 5}]
    m = ev.report(rows)
    assert (m["caught"], m["missed"], m["false_alarms"], m["correct_real"]) == (1, 1, 1, 1)
    assert m["precision"] == 0.5 and m["recall"] == 0.5 and m["false_alarm_rate"] == 0.5
