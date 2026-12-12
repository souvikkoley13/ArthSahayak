"""Hour-0 skeleton: creates EVERY folder and file of the project with working stubs (owner: P2).

Run ONCE, by P2, from the repo root, on branch p2/skeleton:
    python tools/scaffold.py
It never overwrites a file that already exists (safe to re-run).

Why: with stubs in place on main, the app already starts, imports never fail,
CI is green, and each person REPLACES their own stub files on their own branch.
Nobody waits for anybody's module to exist. Contract files (schemas.py, mock.py,
config.py, lib/api.ts, lib/demo.ts) are NOT stubs: copy them in full from the guide
before committing, because they are the agreement everybody codes against.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

STUBS: dict[str, str] = {
    # ---------------- backend: package markers ----------------
    "backend/app/__init__.py": "",
    "backend/tests/__init__.py": "",
    "backend/scripts/__init__.py": "",
    # ---------------- backend: P1 stubs ----------------
    "backend/app/rules.py": '''"""STUB (owner: P1). Replace with the full file from the guide."""
from .schemas import Flag

RULES: list = []


def run_rules(text: str, lang: str = "en") -> tuple[int, list[Flag]]:
    return 0, []
''',
    "backend/app/scoring.py": '''"""STUB (owner: P1). Replace with the full file from the guide."""
from .schemas import DomainInfo, Flag

W_LLM = 0.7
W_MODEL = 0.3


def fuse(llm, rules, domains, w_llm=W_LLM, model=None, w_model=W_MODEL) -> int:
    return int(rules if llm is None else llm)


def merge_flags(llm_flags: list[Flag], rule_flags: list[Flag]) -> list[Flag]:
    return sorted(llm_flags, key=lambda f: f.start)


def rules_explanation(score: int, flags: list[Flag], lang: str) -> str:
    return "Stub explanation."
''',
    "backend/app/prompts.py": '''"""STUB (owner: P1). Replace with the full file from the guide."""
SYSTEM = "You are ArthSahayak."
LANG_LINE = {"en": "Answer in English.", "hinglish": "Answer in Hinglish."}


def system_prompt() -> str:
    return SYSTEM
''',
    "backend/app/llm.py": '''"""STUB (owner: P1). Replace with the full file from the guide. Returns None = rules-only mode."""
from pydantic import BaseModel

from .schemas import Flag


class LLMFlag(BaseModel):
    quote: str
    type: str
    reason: str


class LLMVerdict(BaseModel):
    risk: int
    text_read: str
    flags: list[LLMFlag]
    explanation: str


async def judge(text, image_b64, lang) -> LLMVerdict | None:
    return None


def spans_from_quotes(text: str, verdict: LLMVerdict) -> list[Flag]:
    return []
''',
    # ---------------- backend: P2 stubs ----------------
    "backend/app/links.py": '''"""STUB (owner: P2). Replace with the full file from the guide."""
from .schemas import DomainInfo


def extract_hosts(text: str) -> list[str]:
    return []


async def domain_ages(hosts: list[str]) -> list[DomainInfo]:
    return []


def domain_score(domains: list[DomainInfo]) -> int | None:
    return None
''',
    "backend/app/embed.py": '''"""STUB (owner: P2). Replace with the full file from the guide."""
import numpy as np

DIM = 2048


def embed(text: str) -> np.ndarray:
    return np.zeros(DIM, dtype=np.float32)


def embed_many(texts: list[str]) -> np.ndarray:
    return np.zeros((len(texts), DIM), dtype=np.float32)
''',
    "backend/app/classifier.py": '''"""STUB (owner: P2). Replace with the full file from the guide. None = no learned signal."""


def load(path=None) -> bool:
    return False


def predict(text: str) -> int | None:
    return None
''',
    "backend/app/catalog.py": '''"""STUB (owner: P2). Replace with the full file from the guide."""
from .schemas import BuyRequest, BuyResponse, Gig


def safer_gigs(message: str, k: int = 3) -> list[Gig]:
    return []


def before_you_buy(req: BuyRequest) -> BuyResponse:
    return BuyResponse(picks=[], perks=[], nudge="", saving=0)
''',
    "backend/app/cache.py": '''"""STUB (owner: P2). Replace with the full file from the guide."""


def key_for(text, image_b64, lang) -> str:
    return ""


def get(key: str) -> dict | None:
    return None


def put(key: str, value: dict) -> None:
    pass
''',
    "backend/tests/test_skeleton.py": '''"""Skeleton smoke test (owner: P2). Passes on the stubs AND on the finished app."""
from fastapi.testclient import TestClient

from app.main import app
from app.schemas import AnalyzeResponse

client = TestClient(app)


def test_health_answers():
    assert client.get("/health").json()["ok"] is True


def test_analyze_returns_a_valid_contract_shape():
    r = client.post("/analyze", json={"text": "hello", "lang": "en"})
    assert r.status_code == 200
    AnalyzeResponse(**r.json())
''',
    # ---------------- frontend stubs (P3 owns all but the P4 lines) ----------------
    "frontend/app/page.tsx": '// STUB (owner: P4). Replace with the full file from the guide.\nexport default function Home() {\n  return <main className="p-6">ArthSahayak: landing page coming soon.</main>;\n}\n',
    "frontend/app/check/page.tsx": '// STUB (owner: P3).\nimport CheckClient from "./CheckClient";\n\nexport default function CheckPage() {\n  return <CheckClient />;\n}\n',
    "frontend/app/check/CheckClient.tsx": '"use client";\n// STUB (owner: P3).\nexport default function CheckClient() {\n  return <main className="p-6">Checker coming soon.</main>;\n}\n',
    "frontend/app/buy/page.tsx": '// STUB (owner: P4).\nimport BuyClient from "./BuyClient";\n\nexport default function BuyPage() {\n  return <BuyClient />;\n}\n',
    "frontend/app/buy/BuyClient.tsx": '"use client";\n// STUB (owner: P4).\nexport default function BuyClient() {\n  return <main className="p-6">Before you buy coming soon.</main>;\n}\n',
    "frontend/components/Nav.tsx": "// STUB (owner: P3).\nexport default function Nav() {\n  return null;\n}\n",
    "frontend/components/ScoreDial.tsx": "// STUB (owner: P3).\nexport default function ScoreDial(_: { score: number; band: \"safe\" | \"caution\" | \"scam\" }) {\n  return null;\n}\n",
    "frontend/components/HighlightedText.tsx": "// STUB (owner: P3).\nimport type { Flag } from \"@/lib/api\";\n\nexport default function HighlightedText({ text }: { text: string; flags: Flag[] }) {\n  return <p>{text}</p>;\n}\n",
    "frontend/components/FlagList.tsx": "// STUB (owner: P3).\nimport type { Flag } from \"@/lib/api\";\n\nexport default function FlagList(_: { text: string; flags: Flag[] }) {\n  return null;\n}\n",
    "frontend/components/LoadingSteps.tsx": "// STUB (owner: P3).\nexport default function LoadingSteps() {\n  return <p>Checking...</p>;\n}\n",
    "frontend/components/LangToggle.tsx": "// STUB (owner: P3).\nimport type { Lang } from \"@/lib/api\";\n\nexport default function LangToggle(_: { lang: Lang; onChange: (l: Lang) => void }) {\n  return null;\n}\n",
    "frontend/components/GigCards.tsx": "// STUB (owner: P3).\nimport type { Gig } from \"@/lib/api\";\n\nexport default function GigCards(_: { gigs: Gig[] }) {\n  return null;\n}\n",
    "frontend/components/UploadBox.tsx": "// STUB (owner: P3).\nexport default function UploadBox(_: { image: string | null; onImage: (b64: string | null) => void }) {\n  return null;\n}\n",
    "frontend/components/ShareCard.tsx": "// STUB (owner: P4).\nexport default function ShareCard(_: { score: number; band: string; flags: number }) {\n  return null;\n}\n",
    "frontend/components/PickCards.tsx": "// STUB (owner: P4).\nimport type { BuyResponse } from \"@/lib/api\";\n\nexport default function PickCards(_: { picks: BuyResponse[\"picks\"] }) {\n  return null;\n}\n",
    "frontend/lib/image.ts": "// STUB (owner: P3).\nexport async function fileToBase64Jpeg(_file: File): Promise<string> {\n  throw new Error(\"not built yet\");\n}\n",
    "frontend/lib/segments.ts": "// STUB (owner: P3).\nimport type { Flag } from \"@/lib/api\";\n\nexport type Segment = { text: string; flag?: Flag; index?: number };\n\nexport function segments(text: string, _flags: Flag[]): Segment[] {\n  return [{ text }];\n}\n",
}

FOLDERS = ["backend/data/raw", "backend/data/dataset", "backend/data/model", "backend/data/eval",
           "backend/data/index", "contract", "frontend/public", "frontend/tests", "docs"]

KEEP = "backend/data/eval/.gitkeep", "backend/data/model/.gitkeep", "contract/.gitkeep", "docs/.gitkeep"


def main() -> None:
    made = skipped = 0
    for d in FOLDERS:
        (ROOT / d).mkdir(parents=True, exist_ok=True)
    for rel in KEEP:
        p = ROOT / rel
        if not p.exists():
            p.write_text("")
    for rel, body in STUBS.items():
        p = ROOT / rel
        if p.exists():
            skipped += 1
            continue
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(body, encoding="utf-8", newline="\n")
        made += 1
    print(f"Created {made} stub files, kept {skipped} existing files.")
    print("Next: copy the CONTRACT files in full from the guide (see section 2, step 0:12), then commit.")


if __name__ == "__main__":
    main()
