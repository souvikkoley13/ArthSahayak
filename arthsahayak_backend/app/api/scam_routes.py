import logging
import os
import tempfile
from pathlib import Path

from fastapi import APIRouter, File, HTTPException, UploadFile
from starlette.concurrency import run_in_threadpool

from app.config import MAX_IMAGE_BYTES, UPLOAD_DIR
from app.schemas.scam import ScamImageResult, ScamPrediction, ScamTextRequest
from app.services import scam_service

router = APIRouter(prefix="/api/scam", tags=["Scam detection"])
logger = logging.getLogger(__name__)
ALLOWED_TYPES = {"image/jpeg", "image/png", "image/webp"}
ALLOWED_SIGNATURES = {
    "image/jpeg": (b"\xff\xd8\xff",),
    "image/png": (b"\x89PNG\r\n\x1a\n",),
    "image/webp": (b"RIFF",),
}


@router.post("/text", response_model=ScamPrediction)
async def check_text(payload: ScamTextRequest):
    message = payload.message.strip()
    if not message:
        raise HTTPException(status_code=422, detail="Message cannot be empty.")
    try:
        result = await run_in_threadpool(scam_service.predict_text, message)
        return {"success": True, **result}
    except Exception:
        # Do not expose stack traces, local paths, model details or API secrets.
        logger.exception("Scam text prediction failed")
        raise HTTPException(status_code=503, detail="Scam detection is temporarily unavailable.")


@router.post("/image", response_model=ScamImageResult)
async def check_image(file: UploadFile = File(...)):
    if file.content_type not in ALLOWED_TYPES:
        raise HTTPException(status_code=415, detail="Upload a JPEG, PNG or WebP image.")

    data = await file.read(MAX_IMAGE_BYTES + 1)
    if not data:
        raise HTTPException(status_code=422, detail="Uploaded image is empty.")
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image exceeds the upload size limit.")
    if not any(data.startswith(sig) for sig in ALLOWED_SIGNATURES[file.content_type]):
        raise HTTPException(status_code=415, detail="File content does not match its image type.")
    if file.content_type == "image/webp" and data[8:12] != b"WEBP":
        raise HTTPException(status_code=415, detail="Invalid WebP image.")

    suffix = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}[file.content_type]
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    temp_path = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix, dir=UPLOAD_DIR) as tmp:
            tmp.write(data)
            temp_path = tmp.name
        result = await run_in_threadpool(scam_service.process_image, temp_path)
        return {"success": True, **result}
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except Exception:
        logger.exception("Scam image analysis failed")
        raise HTTPException(status_code=503, detail="Image analysis is temporarily unavailable.")
    finally:
        if temp_path:
            Path(temp_path).unlink(missing_ok=True)
