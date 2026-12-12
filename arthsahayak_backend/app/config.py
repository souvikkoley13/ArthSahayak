import os
import tempfile

from dotenv import load_dotenv

load_dotenv()


def _csv_env(name: str, default: str = "") -> list[str]:
    return [item.strip() for item in os.getenv(name, default).split(",") if item.strip()]


FRONTEND_ORIGINS = _csv_env(
    "FRONTEND_ORIGINS",
    "https://arthsahayak.vercel.app,http://localhost:3000,http://127.0.0.1:3000",
)
# Optional regex for extra allowed origins, e.g. Vercel preview URLs: https://arthsahayak-.*\.vercel\.app
FRONTEND_ORIGIN_REGEX = os.getenv("FRONTEND_ORIGIN_REGEX", "").strip() or None
MAX_IMAGE_BYTES = int(os.getenv("MAX_IMAGE_BYTES", str(5 * 1024 * 1024)))
UPLOAD_DIR = os.getenv("UPLOAD_DIR", os.path.join(tempfile.gettempdir(), "arthsahayak_uploads"))
