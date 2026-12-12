"""Link extraction and domain-age look-up for the frontend-facing `/analyze` route.

Scam sites are usually days old. Ages come from `data/domain_cache.json` first (so the
demo domains always work), then from a live WHOIS query when `WHOIS_LIVE` is on and
`python-whois` is installed. Any failure means "age unknown", never an error.
"""
from __future__ import annotations

import json
import logging
import os
import re
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FutureTimeout
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse

logger = logging.getLogger(__name__)

DATA_DIR = Path(__file__).resolve().parents[2] / "data"
_TLDS = (
    "com|in|xyz|top|online|site|club|info|net|org|co|io|me|ly|gd|live|shop|app|click|icu|buzz|vip|work|cyou|cfd|sbs|link|store"
)
URL_RE = re.compile(
    r"(?:https?://|www\.)[^\s<>\"')]+"
    rf"|(?<![@\w./-])[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:{_TLDS})\b(?:/[^\s<>\"')]*)?",
    re.IGNORECASE,
)

# Big, old platforms: never looked up, never scored.
TRUSTED = {
    "google.com", "youtube.com", "linkedin.com", "internshala.com", "naukri.com", "instagram.com",
    "whatsapp.com", "wa.me", "t.me", "telegram.org", "gov.in", "amazon.in", "flipkart.com",
    "unstop.com", "github.com", "forms.gle",
}
# Cheap endings that scam sites favour (used only when the real age is unknown).
SUSPICIOUS_TLDS = {"xyz", "top", "click", "icu", "buzz", "vip", "cyou", "cfd", "sbs", "work", "link", "online", "site"}
WHOIS_TIMEOUT_S = 4.0
MAX_HOSTS = 5


@dataclass(frozen=True)
class Link:
    start: int
    end: int
    host: str


def _load_cache() -> dict[str, int | None]:
    try:
        return json.loads((DATA_DIR / "domain_cache.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


_CACHE: dict[str, int | None] = _load_cache()


def registered_domain(host: str) -> str:
    parts = host.split(".")
    if len(parts) >= 3 and parts[-2] in {"co", "ac", "gov", "org", "net"} and len(parts[-1]) == 2:
        return ".".join(parts[-3:])
    return ".".join(parts[-2:])


def is_trusted(host: str) -> bool:
    reg = registered_domain(host)
    return reg in TRUSTED or host.endswith(".gov.in") or reg.endswith(".gov.in")


def find_links(text: str) -> list[Link]:
    """Untrusted links in `text`, with character offsets, at most MAX_HOSTS distinct hosts."""
    links: list[Link] = []
    hosts: set[str] = set()
    for m in URL_RE.finditer(text or ""):
        start, end = m.start(), m.end()
        while end > start and text[end - 1] in ".,;:!?)\"'":
            end -= 1
        raw = text[start:end]
        url = raw if raw.lower().startswith("http") else "http://" + raw
        try:
            host = (urlparse(url).hostname or "").lower().removeprefix("www.")
        except ValueError:
            continue
        if not host or "." not in host or is_trusted(host):
            continue
        if host not in hosts and len(hosts) >= MAX_HOSTS:
            continue
        hosts.add(host)
        links.append(Link(start, end, host))
    return links


def _whois_age_days(domain: str) -> int | None:
    try:
        import whois  # python-whois, optional
    except ImportError:
        return None
    try:
        created = whois.whois(domain).creation_date
    except Exception:  # noqa: BLE001 - WHOIS servers fail in many ways; unknown age is fine
        return None
    if isinstance(created, list):
        created = min((c for c in created if c), default=None)
    if not isinstance(created, datetime):
        return None
    if created.tzinfo is None:
        created = created.replace(tzinfo=timezone.utc)
    return max(0, (datetime.now(timezone.utc) - created).days)


def whois_enabled() -> bool:
    return os.getenv("WHOIS_LIVE", "true").strip().lower() in {"1", "true", "yes", "on"}


def domain_ages(hosts: list[str]) -> dict[str, int | None]:
    """Age in days for each host (None = unknown). Cache first, then live WHOIS with a hard timeout."""
    ages: dict[str, int | None] = {}
    pending: list[str] = []
    for host in hosts:
        reg = registered_domain(host)
        if reg in _CACHE and _CACHE[reg] is not None:
            ages[host] = int(_CACHE[reg])  # type: ignore[arg-type]
        else:
            ages[host] = None
            pending.append(host)
    if pending and whois_enabled():
        pool = ThreadPoolExecutor(max_workers=len(pending))
        futures = {h: pool.submit(_whois_age_days, registered_domain(h)) for h in pending}
        try:
            for host, fut in futures.items():
                try:
                    ages[host] = fut.result(timeout=WHOIS_TIMEOUT_S)
                except FutureTimeout:
                    logger.info("WHOIS timed out for %s", host)
        finally:
            pool.shutdown(wait=False, cancel_futures=True)
    return ages


def domain_signal(ages: dict[str, int | None]) -> float | None:
    """0-100 risk from the youngest known domain, or None when no age is known."""
    known = [a for a in ages.values() if a is not None]
    if not known:
        return None
    youngest = min(known)
    return 95.0 if youngest < 30 else 70.0 if youngest < 180 else 40.0 if youngest < 365 else 5.0


def domain_bump(ages: dict[str, int | None]) -> int:
    known = [a for a in ages.values() if a is not None]
    if not known:
        return 0
    youngest = min(known)
    return 15 if youngest < 30 else 8 if youngest < 180 else 0
