"""Safer-gig matching and 'Before you buy' picks (owner: P2).

Loads the JSON catalogues once at startup, embeds them (or loads the vectors
precomputed by scripts/build_index.py), and answers nearest-neighbour queries.
"""
import json

import numpy as np

from .config import DATA_DIR
from .embed import embed, embed_many, top_k
from .schemas import BuyRequest, BuyResponse, Gig, Pick

LUNCH_RUPEES = 160  # one canteen thali; 4000 / 160 = 25 lunches (Priya story)
INDEX_DIR = DATA_DIR / "index"

GIGS: list[dict] = json.loads((DATA_DIR / "gigs.json").read_text(encoding="utf-8"))
PRODUCTS: list[dict] = json.loads((DATA_DIR / "products.json").read_text(encoding="utf-8"))
PERKS: dict[str, list[str]] = json.loads((DATA_DIR / "perks.json").read_text(encoding="utf-8"))


def gig_doc(g: dict) -> str:
    return f"{g['title']} {g['tags']}"


def product_doc(p: dict) -> str:
    return f"{p['name']} {p['category']} {p['tags']}"


def _load_or_build(name: str, docs: list[str]) -> np.ndarray:
    path = INDEX_DIR / f"{name}.npy"
    if path.exists():
        m = np.load(path)
        if m.shape[0] == len(docs):  # stale index (catalogue edited) -> rebuild in memory
            return m
    return embed_many(docs)


GIG_VECS = _load_or_build("gigs", [gig_doc(g) for g in GIGS])
PRODUCT_VECS = _load_or_build("products", [product_doc(p) for p in PRODUCTS])


def safer_gigs(message: str, k: int = 3) -> list[Gig]:
    hits = top_k(embed(message), GIG_VECS, k)
    return [Gig(title=GIGS[i]["title"], pay=GIGS[i]["pay"], url=GIGS[i]["url"], why=GIGS[i].get("why", ""))
            for i, _ in hits]


def _rupees(n: int) -> str:
    s = str(n)
    if len(s) <= 3:
        return "₹" + s
    head, tail = s[:-3], s[-3:]
    parts = []
    while len(head) > 2:
        parts.insert(0, head[-2:])
        head = head[:-2]
    if head:
        parts.insert(0, head)
    return "₹" + ",".join(parts) + "," + tail  # Indian grouping: 1,00,000


def before_you_buy(req: BuyRequest) -> BuyResponse:
    q = embed(req.product)
    ranked = top_k(q, PRODUCT_VECS, k=len(PRODUCTS))
    category = PRODUCTS[ranked[0][0]]["category"] if ranked and ranked[0][1] > 0.15 else None

    picks: list[Pick] = []
    if category:
        cheaper = [PRODUCTS[i] for i, _ in ranked
                   if PRODUCTS[i]["category"] == category and PRODUCTS[i]["price"] < req.price]
        cheaper.sort(key=lambda p: -p["price"])  # closest to what they wanted first
        for p in cheaper[:3]:
            save = req.price - p["price"]
            picks.append(Pick(name=p["name"], price=p["price"], url=p.get("url", ""),
                              why=f"Saves {_rupees(save)} ({round(100 * save / req.price)}% less)"))

    perks = PERKS.get(category or "", []) + PERKS["_default"][:1]
    lunches = req.price // LUNCH_RUPEES
    nudge = f"{_rupees(req.price)} = {lunches} canteen lunches"
    if req.budget:
        pct = round(100 * req.price / req.budget)
        nudge += f", or {pct}% of your {_rupees(req.budget)} budget"
    saving = req.price - picks[0].price if picks else 0
    return BuyResponse(picks=picks, perks=perks, nudge=nudge, saving=saving)
