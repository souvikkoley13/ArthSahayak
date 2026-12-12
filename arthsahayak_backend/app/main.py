from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse

from app.api.deal_routes import router as deal_router
from app.api.scam_routes import router as scam_router
from app.config import FRONTEND_ORIGINS

app = FastAPI(
    title="ArthSahayak API",
    description="Backend API for scam detection and student deal discovery.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=FRONTEND_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)

app.include_router(scam_router)
app.include_router(deal_router)


@app.get("/", include_in_schema=False)
def root():
    return RedirectResponse(url="/docs")


@app.get("/health", tags=["Health"])
def health():
    return {"status": "ok", "service": "arthsahayak-backend"}
