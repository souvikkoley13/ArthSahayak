"""Download the embedding model and convert it to the memory-mapped layout (run once, at build time).

    python scripts/fetch_models.py            # no-op if models/minilm is already complete
    python scripts/fetch_models.py --force    # download and convert again

Render runs it from `buildCommand`, so the service starts with the files already on disk. The API also
calls the same function on first use as a safety net (slower first request).
"""
import argparse
import logging
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import model_store  # noqa: E402


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--dir", default=None, help="target directory (default: models/minilm or $EMBEDDING_MODEL_DIR)")
    args = ap.parse_args()
    path = model_store.ensure_model(args.dir, force=args.force)
    size = sum(f.stat().st_size for f in path.iterdir() if f.is_file()) / 2**20
    print(f"Embedding model ready in {path} ({size:.0f} MB)")


if __name__ == "__main__":
    main()
