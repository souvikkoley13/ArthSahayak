"""Request/response models for the frontend-facing routes.

They mirror the zod schemas in `frontend/lib/api.ts` field for field. Do not rename
a field here without changing that file too.
"""
from typing import Literal

from pydantic import BaseModel, Field


class AnalyzeRequest(BaseModel):
    text: str | None = Field(default=None, max_length=5000)
    image_b64: str | None = Field(default=None, max_length=8_000_000)  # base64 of <= 5 MB
    lang: Literal["en", "hinglish"] = "en"


class Flag(BaseModel):
    start: int
    end: int
    type: str
    reason: str
    source: Literal["llm", "rule"]


class DomainInfo(BaseModel):
    host: str
    age_days: int | None = None


class Gig(BaseModel):
    title: str
    pay: str
    url: str
    why: str


class Signals(BaseModel):
    llm: float | None = None
    rules: float
    domain: float | None = None
    model: float | None = None


class AnalyzeResponse(BaseModel):
    score: int = Field(ge=0, le=100)
    band: Literal["safe", "caution", "scam"]
    text: str
    flags: list[Flag]
    domains: list[DomainInfo]
    explanation: str
    alternatives: list[Gig]
    signals: Signals
    mode: Literal["full", "rules_only", "mock", "cached"]


class BuyRequest(BaseModel):
    product: str = Field(min_length=2, max_length=120)
    price: float = Field(gt=0, le=1_000_000)
    budget: float | None = Field(default=None, gt=0, le=10_000_000)


class Pick(BaseModel):
    name: str
    price: float
    why: str
    url: str


class BuyResponse(BaseModel):
    picks: list[Pick]
    perks: list[str]
    nudge: str
    saving: float
