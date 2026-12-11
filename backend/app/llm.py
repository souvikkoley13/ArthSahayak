"""STUB (owner: P1). Replace with the full file from the guide. Returns None = rules-only mode."""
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
