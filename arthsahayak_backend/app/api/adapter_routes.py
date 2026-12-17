"""Routes the Next.js frontend calls: `POST /analyze` and `POST /before-you-buy`.

They keep the contract in `frontend/lib/api.ts` and delegate to the scam classifier
(`scam_service`), the red-flag rules and the catalogue. The lower-level routes
(`/api/scam/*`, `/api/deals/search`) stay available for direct use.
"""
from __future__ import annotations

import asyncio
import logging
import os
import tempfile
from pathlib import Path

from fastapi import APIRouter, HTTPException
from starlette.concurrency import run_in_threadpool

from app.config import MAX_IMAGE_BYTES, UPLOAD_DIR
from app.schemas.adapter import (
    AnalyzeRequest,
    AnalyzeResponse,
    BuyRequest,
    BuyResponse,
    ParseSpendsRequest,
    ParseSpendsResponse,
    ReadProductRequest,
    ReadProductResponse,
    TranscribeRequest,
    TranscribeResponse,
)
from app.services import analyze, catalog, product_ai, product_reader, scam_service, speech_reader, spend_parser

router = APIRouter(tags=["Frontend contract"])
logger = logging.getLogger(__name__)
MAX_TEXT_CHARS = 5000


def _flag(name: str, default: str = "false") -> bool:
    return os.getenv(name, default).strip().lower() in {"1", "true", "yes", "on"}


@router.post("/analyze", response_model=AnalyzeResponse)
async def analyze_message(payload: AnalyzeRequest):
    text = (payload.text or "").strip()
    image = (payload.image_b64 or "").strip()
    if not text and not image:
        raise HTTPException(status_code=422, detail="Paste a message or upload a screenshot.")

    model_pct: float | None
    if image:  # a screenshot wins: its text is read, translated and then scored like a pasted message
        try:
            data, suffix = analyze.decode_image(image, MAX_IMAGE_BYTES)
        except analyze.ImageError as exc:
            raise HTTPException(status_code=exc.status, detail=str(exc)) from None
        os.makedirs(UPLOAD_DIR, exist_ok=True)
        temp_path = None
        try:
            with tempfile.NamedTemporaryFile(delete=False, suffix=suffix, dir=UPLOAD_DIR) as tmp:
                tmp.write(data)
                temp_path = tmp.name
            result = await run_in_threadpool(scam_service.process_image, temp_path)
        except ValueError as exc:  # no text found in the picture
            raise HTTPException(status_code=422, detail=str(exc)) from None
        except Exception:  # noqa: BLE001 - never leak paths, keys or stack traces
            logger.exception("Screenshot analysis failed")
            raise HTTPException(status_code=503, detail="Screenshot reading is temporarily unavailable. Paste the text instead.") from None
        finally:
            if temp_path:
                Path(temp_path).unlink(missing_ok=True)
        text = (result.get("translated_text") or "").strip()[:MAX_TEXT_CHARS]
        model_pct = float(result["scam_probability"])
    else:
        try:
            prediction = await run_in_threadpool(scam_service.predict_text, text)
            model_pct = float(prediction["scam_probability"])
        except Exception:  # noqa: BLE001 - fall back to rules + domain age, and say so in `mode`
            logger.exception("Classifier unavailable, answering from rules only")
            model_pct = None

    return await run_in_threadpool(analyze.build_response, text, model_pct, payload.lang)


@router.post("/before-you-buy", response_model=BuyResponse)
async def before_you_buy(payload: BuyRequest):
    product = payload.product.strip()
    if len(product) < 2:
        raise HTTPException(status_code=422, detail="Tell us what you want to buy.")

    cap = catalog.alternatives_cap(payload.price, payload.budget)
    # Gemini (product understanding + alternatives) and the optional live retailer search run side by side;
    # either may come back empty, and the offline catalogue still answers.
    if payload.demo:
        return catalog.before_you_buy(product, payload.price, payload.budget)
    ai_call = _ai_answer(product, payload.price, payload.budget, cap)
    if _flag("LIVE_DEALS"):
        ai, live = await asyncio.gather(ai_call, _live_picks(product, payload.price, payload.budget))
    else:
        ai, live = await ai_call, []
    return catalog.before_you_buy(product, payload.price, payload.budget, live, ai=ai, mrp=payload.mrp)


async def _ai_answer(product: str, price: float, budget: float | None, cap: float) -> dict | None:
    """Gemini's answer, but never wait longer than BUY_AI_WAIT_S: a slow call keeps running in its thread and
    fills the cache, so the next identical question is instant, while this one is answered offline."""
    try:
        return await asyncio.wait_for(
            run_in_threadpool(product_ai.ask, product, price, budget, cap), float(os.getenv("BUY_AI_WAIT_S", "13"))
        )
    except Exception:  # noqa: BLE001 - timeout or anything else: the offline answer still goes out
        logger.warning("Before-you-buy answered without Gemini", exc_info=True)
        return None


async def _live_picks(product: str, price: float, budget: float | None) -> list[dict]:
    """Verified cheaper listings from the retailer search, or [] on any problem or timeout."""
    try:
        from app.services import deal_service  # imported lazily: model2 is big and does network I/O

        timeout = float(os.getenv("LIVE_DEALS_TIMEOUT_S", "8"))
        result = await asyncio.wait_for(
            run_in_threadpool(deal_service.find_deals, product, price, budget or price, None), timeout
        )
        results = result.get("deal_results", {})
        deals = results.get("result_groups", {}).get("verified_cheaper_deals", results.get("deals", []))
        return catalog.live_picks_from_deals(deals, price)
    except Exception:  # noqa: BLE001 - live search is a bonus; the catalogue answer is always returned
        logger.warning("Live deal search skipped", exc_info=True)
        return []


_MIME = {".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"}


@router.post("/read-product", response_model=ReadProductResponse)
async def read_product(payload: ReadProductRequest):
    """A product screenshot (shopping app or site) -> name and price, so the student doesn't have to type them."""
    try:
        data, suffix = analyze.decode_image(payload.image_b64, MAX_IMAGE_BYTES)
    except analyze.ImageError as exc:
        raise HTTPException(status_code=exc.status, detail=str(exc)) from None
    try:
        product = await run_in_threadpool(product_reader.read, data, _MIME[suffix])
    except Exception:  # noqa: BLE001 - never leak keys or stack traces
        logger.exception("Product screenshot reading failed")
        raise HTTPException(status_code=503, detail="Screenshot reading is busy right now. Type the product and price instead.") from None
    if product is None:
        raise HTTPException(status_code=422, detail="We couldn't find a product in that screenshot. Try a product page or your cart.")
    return product


@router.post("/parse-spends", response_model=ParseSpendsResponse)
async def parse_spends(payload: ParseSpendsRequest):
    """Money diary: free text or a bank/UPI SMS -> spend entries. Rules first; Gemini only for the leftovers."""
    text = payload.text.strip()
    if not text:
        raise HTTPException(status_code=422, detail="Type what you spent, like: chai 20, auto 60.")
    return await run_in_threadpool(spend_parser.parse, text, payload.today)


@router.post("/transcribe", response_model=TranscribeResponse)
async def transcribe(payload: TranscribeRequest):
    """Money diary voice typing: a short voice note (English, Hindi or Hinglish) -> text the diary parser can read."""
    try:
        data, mime = speech_reader.decode_audio(payload.audio_b64)
    except speech_reader.AudioError as exc:
        raise HTTPException(status_code=exc.status, detail=str(exc)) from None
    try:
        text = await run_in_threadpool(speech_reader.transcribe, data, mime)
    except Exception:  # noqa: BLE001 - never leak keys or stack traces
        logger.exception("Voice reading failed")
        raise HTTPException(status_code=503, detail="Voice reading is busy right now. Type what you spent instead.") from None
    if not text:
        raise HTTPException(status_code=422, detail="We couldn't hear anything. Try again, closer to the phone.")
    return {"text": text}
