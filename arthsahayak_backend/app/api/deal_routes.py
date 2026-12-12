from fastapi import APIRouter, HTTPException
from starlette.concurrency import run_in_threadpool

from app.schemas.deals import DealSearchRequest
from app.services.deal_service import find_deals, suggested_websites

router = APIRouter(prefix="/api/deals", tags=["Deal finder"])


@router.post("/search")
async def search_deals(payload: DealSearchRequest):
    try:
        result = await run_in_threadpool(
            find_deals,
            payload.product.strip(),
            payload.found_price,
            payload.budget,
            str(payload.product_url) if payload.product_url else None,
        )
        deal_results = result.get("deal_results", {})
        groups = deal_results.get("result_groups", {})
        deals = groups.get("verified_cheaper_deals", deal_results.get("deals", []))
        could_not_check = groups.get("could_not_check", [])
        # Keep the public message simple while preserving detailed diagnostics internally.
        message = "Better deals found!" if deals else "No better deals found yet."
        return {
            "success": True,
            "message": message,
            "product_analysis": result.get("product_analysis", {}),
            "original_price": result.get("original_price"),
            "budget": result.get("budget"),
            "deals": deals,
            "suggested_websites": suggested_websites(could_not_check),
            "status": deal_results.get("status"),
            "verified_at": deal_results.get("verified_at"),
            "cache": deal_results.get("cache", {}),
            "diagnostics": {
                "discovered_pages": deal_results.get("discovered_pages", 0),
                "checked_pages": deal_results.get("checked_pages", 0),
                "rejected_pages": deal_results.get("rejected_pages", 0),
                "search_warnings": deal_results.get("search_warnings", []),
                "could_not_check": could_not_check,
            },
        }
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except Exception:
        raise HTTPException(status_code=503, detail="Deal search is temporarily unavailable.")
