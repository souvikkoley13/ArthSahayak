"""Settings read once from environment variables (owner: P2).

Every other module imports `settings` from here, so nobody calls os.getenv()
directly and the full list of knobs lives in one place.
"""
import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent  # .../backend
DATA_DIR = BASE_DIR / "data"

# Loads backend/.env on your laptop. On Render the variables come from the dashboard.
load_dotenv(BASE_DIR / ".env")


def _bool(name: str, default: bool) -> bool:
    return os.getenv(name, str(default)).strip().lower() in {"1", "true", "yes", "on"}


def _list(name: str, default: str) -> list[str]:
    return [x.strip().rstrip("/") for x in os.getenv(name, default).split(",") if x.strip()]


@dataclass(frozen=True)
class Settings:
    gemini_api_key: str = (os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or "").strip()
    llm_model: str = os.getenv("LLM_MODEL", "gemini-3.5-flash-lite").strip()
    llm_fallback_model: str = os.getenv("LLM_FALLBACK_MODEL", "gemini-3.5-flash").strip()
    llm_effort: str = os.getenv("LLM_EFFORT", "low").strip()
    llm_timeout_s: float = float(os.getenv("LLM_TIMEOUT_S", "10"))
    use_mock: bool = _bool("USE_MOCK", False)
    cors_origins: list[str] = field(default_factory=lambda: _list("CORS_ORIGINS", "http://localhost:3000"))
    cors_origin_regex: str | None = os.getenv("CORS_ORIGIN_REGEX", "").strip() or None
    whois_live: bool = _bool("WHOIS_LIVE", True)

    @property
    def llm_enabled(self) -> bool:
        return bool(self.gemini_api_key)


settings = Settings()
