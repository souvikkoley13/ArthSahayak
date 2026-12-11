"""Tiny local text embeddings with numpy (owner: P2).

Hashed word + character-trigram TF vectors, L2-normalised. No API key, no
model download, ~0 MB RAM, deterministic, so it runs on any free tier.
Catalogue vectors are precomputed once by scripts/build_index.py; at request
time we embed only the query. Swap embed() for an embeddings API later
without touching callers.
"""
import re
import zlib

import numpy as np

DIM = 2048
_WORD = re.compile(r"[a-z0-9₹]+")
STOP = {"the", "a", "an", "and", "or", "for", "to", "of", "in", "on", "with", "is", "are",
        "you", "your", "me", "my", "i", "we", "our", "it", "this", "that", "per", "be", "will"}


def _tokens(text: str) -> list[str]:
    words = [w for w in _WORD.findall(text.lower()) if w not in STOP]
    grams = [w[i:i + 3] for w in words if len(w) > 3 for i in range(len(w) - 2)]
    return words + words + grams  # words count double


def embed(text: str) -> np.ndarray:
    v = np.zeros(DIM, dtype=np.float32)
    for t in _tokens(text):
        h = zlib.crc32(t.encode())
        v[h % DIM] += 1.0 if (h >> 16) & 1 else -1.0  # signed hashing trick
    n = np.linalg.norm(v)
    return v / n if n else v


def embed_many(texts: list[str]) -> np.ndarray:
    return np.stack([embed(t) for t in texts]) if texts else np.zeros((0, DIM), dtype=np.float32)


def top_k(query_vec: np.ndarray, matrix: np.ndarray, k: int = 3) -> list[tuple[int, float]]:
    if matrix.shape[0] == 0:
        return []
    sims = matrix @ query_vec
    idx = np.argsort(-sims)[:k]
    return [(int(i), float(sims[i])) for i in idx]
