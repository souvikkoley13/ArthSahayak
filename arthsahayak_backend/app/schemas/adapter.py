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
    demo: bool = False  # the scripted Priya demo: answer from the offline catalogue only, so its numbers never change


class Pick(BaseModel):
    name: str
    price: float
    why: str
    url: str
    source: Literal["live", "ai", "catalogue"] | None = None  # where the pick came from
    approx: bool = False  # True when the price is an estimate (Gemini), not a checked listing


class PriceCheck(BaseModel):
    verdict: Literal["robbery", "overpriced", "high", "fair", "good", "too_good"]
    headline: str
    detail: str
    product: str
    typical: float
    low: float
    high: float
    ratio: float
    source: Literal["reference", "ai"] = "reference"  # curated reference, or Gemini's estimate of the usual range


class SameItem(BaseModel):
    status: Literal["cheaper", "not_cheaper", "unknown"]
    text: str


class BudgetLink(BaseModel):
    store: str
    label: str
    url: str


class Understood(BaseModel):
    name: str
    category: str | None = None
    source: Literal["ai", "reference", "typed"]


class TrendPoint(BaseModel):
    label: str
    price: float


class NextSale(BaseModel):
    name: str
    in_days: int
    on_now: bool


class Trend(BaseModel):
    direction: Literal["rising", "falling", "stable"]
    change_30d: float
    change_90d: float
    points: list[TrendPoint]
    lowest: TrendPoint
    basis: str
    next_sale: NextSale | None = None


class Advice(BaseModel):
    action: Literal["skip", "careful", "buy_now", "wait", "ok", "unknown"]
    headline: str
    detail: str


class Store(BaseModel):
    store: str
    url: str
    price: float | None = None
    kind: Literal["verified", "search"]
    note: str


class BuyResponse(BaseModel):
    picks: list[Pick]
    perks: list[str]
    nudge: str
    saving: float
    anchor_price: float | None = None  # what picks and savings are measured against (the typed price unless absurd)
    price_check: PriceCheck | None = None
    trend: Trend | None = None
    advice: Advice | None = None
    stores: list[Store] = []
    same_item: SameItem | None = None
    budget_links: list[BudgetLink] = []
    understood: Understood | None = None
    ai_note: str | None = None
