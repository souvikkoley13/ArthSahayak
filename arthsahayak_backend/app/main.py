import logging
import threading
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse

from app.api.adapter_routes import router as adapter_router
from app.api.deal_routes import router as deal_router
from app.api.scam_routes import router as scam_router
from app.config import FRONTEND_ORIGIN_REGEX, FRONTEND_ORIGINS
from app.services import scam_service

logger = logging.getLogger(__name__)


def _warm_up_models() -> None:
    try:
        scam_service.warm_up()
    except Exception:  # noqa: BLE001 - a missing model must not stop the API; requests will report it
        logger.exception("Model warm-up failed")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Load the models in the background: the server answers /health at once and the
    # first scam check no longer pays the model download/loading time.
    threading.Thread(target=_warm_up_models, name="model-warm-up", daemon=True).start()
    yield


app = FastAPI(
    title="ArthSahayak API",
    description="Backend API for scam detection and student deal discovery.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=FRONTEND_ORIGINS,
    allow_origin_regex=FRONTEND_ORIGIN_REGEX,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)

app.include_router(adapter_router)
app.include_router(scam_router)
app.include_router(deal_router)


@app.get("/", include_in_schema=False)
def root():
    return RedirectResponse(url="/docs")


@app.get("/health", tags=["Health"])
def health():
    return {"status": "ok", "service": "arthsahayak-backend"}
