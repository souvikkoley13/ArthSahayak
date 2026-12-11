"""Pre-answer the demo-student messages and commit them (owner: P2, run by P1 at hour 36).

Calls the LIVE LLM once per demo message (en + hinglish) and stores the answers in
data/demo_cache.json. The API serves these instantly, so the judges' demo never
waits on, or breaks because of, the LLM.
    GEMINI_API_KEY=... python scripts/warm_cache.py
Needs the LLM on: rules-only answers are refused so a bad cache never ships.
"""
import asyncio
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app import cache  # noqa: E402
from app.main import analyze  # noqa: E402
from app.mock import PRIYA_SCAM  # noqa: E402
from app.schemas import AnalyzeRequest  # noqa: E402

# Must match frontend/lib/demo.ts character for character.
DEMO_TEXTS = [
    PRIYA_SCAM,
    "Hi, this is the HR team at Nimbus Labs. You have an interview on Monday 11 AM for the SDE internship. "
    "Stipend 25,000 per month. Please confirm on this email.",
]


async def main() -> None:
    out: dict[str, dict] = {}
    for text in DEMO_TEXTS:
        for lang in ("en", "hinglish"):
            resp = await analyze(AnalyzeRequest(text=text, lang=lang))
            if resp.mode != "full":
                sys.exit(f"LLM was not used (mode={resp.mode}). Set GEMINI_API_KEY and retry.")
            out[cache.key_for(text, None, lang)] = resp.model_dump()
            print(f"{lang:>8}  score {resp.score}  {text[:50]}...")
    cache.DEMO_FILE.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Wrote {len(out)} answers to {cache.DEMO_FILE}")


asyncio.run(main())
