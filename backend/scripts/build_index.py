"""Precompute catalogue vectors into data/index/*.npy (owner: P2).

Run after every edit to gigs.json or products.json, then commit the .npy files:
    python scripts/build_index.py
The API loads these at startup and only embeds the user's query at request time.
"""
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app.catalog import GIGS, INDEX_DIR, PRODUCTS, gig_doc, product_doc  # noqa: E402
from app.embed import embed_many  # noqa: E402

INDEX_DIR.mkdir(parents=True, exist_ok=True)
np.save(INDEX_DIR / "gigs.npy", embed_many([gig_doc(g) for g in GIGS]))
np.save(INDEX_DIR / "products.npy", embed_many([product_doc(p) for p in PRODUCTS]))
print(f"Saved {len(GIGS)} gig and {len(PRODUCTS)} product vectors to {INDEX_DIR}")
