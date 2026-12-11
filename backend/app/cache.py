"""Result cache (owner: P2).

1) An in-memory LRU keyed by a hash of the input, so repeat forwards of the same
   message skip the LLM (this is the 'hash cache' box in the architecture slide).
2) data/demo_cache.json, written by scripts/warm_cache.py and committed, so the
   demo-student messages answer instantly even if the LLM is slow or down.
"""
import hashlib
import json
from collections import OrderedDict

from .config import DATA_DIR

DEMO_FILE = DATA_DIR / "demo_cache.json"
_MAX = 500
_lru: "OrderedDict[str, dict]" = OrderedDict()
_demo: dict[str, dict] = json.loads(DEMO_FILE.read_text(encoding="utf-8")) if DEMO_FILE.exists() else {}


def key_for(text: str | None, image_b64: str | None, lang: str) -> str:
    h = hashlib.sha256()
    h.update((text or "").strip().lower().encode())
    h.update(b"|")
    h.update((image_b64 or "").encode())
    h.update(b"|" + lang.encode())
    return h.hexdigest()


def get(key: str) -> dict | None:
    if key in _demo:
        return _demo[key]
    if key in _lru:
        _lru.move_to_end(key)
        return _lru[key]
    return None


def put(key: str, value: dict) -> None:
    _lru[key] = value
    _lru.move_to_end(key)
    while len(_lru) > _MAX:
        _lru.popitem(last=False)
