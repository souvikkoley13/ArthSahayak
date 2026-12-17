"""Request/response models for the frontend-facing routes.

They mirror the zod schemas in `frontend/lib/api.ts` field for field. Do not rename
a field here without changing that file too.
"""
from datetime import date as Date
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
    mrp: float | None = Field(default=None, gt=0, le=10_000_000)  # the struck-through "MRP" a product page shows, if any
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


class DiscountCheck(BaseModel):
    """Is the "70% off" on a product page real, or measured against an inflated MRP?"""
    verdict: Literal["inflated", "real", "fair", "unknown"]
    headline: str
    detail: str
    claimed_pct: int  # what the page shows: (MRP - price) / MRP
    real_pct: int | None = None  # against the usual price; negative = above it; None when the usual price is unknown
    mrp: float
    typical: float | None = None
    source: Literal["reference", "ai"] | None = None  # where the usual price came from


class BuyResponse(BaseModel):
    picks: list[Pick]
    perks: list[str]
    nudge: str
    saving: float
    anchor_price: float | None = None  # what picks and savings are measured against (the typed price unless absurd)
    discount_check: DiscountCheck | None = None
    price_check: PriceCheck | None = None
    trend: Trend | None = None
    next_sale: NextSale | None = None  # the next big Indian online sale (electronics only), with or without a trend
    advice: Advice | None = None
    stores: list[Store] = []
    same_item: SameItem | None = None
    budget_links: list[BudgetLink] = []
    understood: Understood | None = None
    ai_note: str | None = None


# ---------- Before you buy: read a product screenshot ----------

class ReadProductRequest(BaseModel):
    image_b64: str = Field(min_length=10, max_length=8_000_000)  # base64 of <= 5 MB


class ReadProductResponse(BaseModel):
    name: str
    price: float | None = None
    mrp: float | None = None
    store: Literal["amazon", "flipkart", "myntra", "meesho", "ajio", "croma", "nykaa", "other"] = "other"


# ---------- Money diary ----------

class ParseSpendsRequest(BaseModel):
    text: str = Field(min_length=1, max_length=2000)
    today: Date | None = None  # the student's own date, so "kal" means their yesterday


class SpendEntry(BaseModel):
    item: str
    amount: float
    category: Literal["food", "travel", "study", "phone", "fun", "shopping", "rent", "health", "other"]
    date: Date
    kind: Literal["spend", "income"] = "spend"
    source: Literal["rule", "ai"]


class ParseSpendsResponse(BaseModel):
    entries: list[SpendEntry]
    unparsed: list[str]


# ---------- Money diary: voice typing ----------

class TranscribeRequest(BaseModel):
    audio_b64: str = Field(min_length=20, max_length=3_000_000)  # base64 of <= 2 MB of WAV (the browser sends 16 kHz mono)


class TranscribeResponse(BaseModel):
    text: str
