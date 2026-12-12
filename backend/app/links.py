"""Link extraction + domain-age check via WHOIS (owner: P2).

Scam sites are usually days old. We look up each linked domain's creation date,
with demo domains pre-cached in data/domain_cache.json so WHOIS rate limits or a
blocked port can never break the live demo.
"""
import asyncio
import json
import re
from datetime import datetime, timezone
from urllib.parse import urlparse

from .config import DATA_DIR, settings
from .schemas import DomainInfo

URL_RE = re.compile(r"(?:https?://|www\.)[^\s<>\"')]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|in|xyz|top|online|site|club|info|net|org|co|io|me|ly|gd|live|shop|app)(?:/[^\s<>\"')]*)?", re.IGNORECASE)

# Big, old platforms: never look them up, never score them.
TRUSTED = {"google.com", "youtube.com", "linkedin.com", "internshala.com", "naukri.com",
           "instagram.com", "whatsapp.com", "wa.me", "t.me", "telegram.org", "gov.in",
           "amazon.in", "flipkart.com", "unstop.com", "github.com"}

CACHE_FILE = DATA_DIR / "domain_cache.json"
_cache: dict[str, int | None] = json.loads(CACHE_FILE.read_text()) if CACHE_FILE.exists() else {}


def extract_hosts(text: str) -> list[str]:
    hosts: list[str] = []
    for raw in URL_RE.findall(text or ""):
        url = raw if raw.lower().startswith("http") else "http://" + raw
        host = (urlparse(url).hostname or "").lower().removeprefix("www.")
        if host and host not in hosts:
            hosts.append(host)
    return hosts[:5]


def _registered_domain(host: str) -> str:
    parts = host.split(".")
    # keep 3 labels for things like example.co.in, 2 otherwise
    if len(parts) >= 3 and parts[-2] in {"co", "ac", "gov", "org", "net"} and len(parts[-1]) == 2:
        return ".".join(parts[-3:])
    return ".".join(parts[-2:])


def _whois_age_days(domain: str) -> int | None:
    import whois  # python-whois; imported lazily so tests don't need the network

    try:
        created = whois.whois(domain).creation_date
    except Exception:
        return None
    if isinstance(created, list):
        created = min(c for c in created if c) if any(created) else None
    if not isinstance(created, datetime):
        return None
    if created.tzinfo is None:
        created = created.replace(tzinfo=timezone.utc)
    return max(0, (datetime.now(timezone.utc) - created).days)


async def domain_ages(hosts: list[str]) -> list[DomainInfo]:
    async def one(host: str) -> DomainInfo:
        dom = _registered_domain(host)
        if dom in TRUSTED or host in TRUSTED:
            return DomainInfo(host=host, age_days=None)
        if dom in _cache:
            return DomainInfo(host=host, age_days=_cache[dom])
        age = None
        if settings.whois_live:
            try:
                age = await asyncio.wait_for(asyncio.to_thread(_whois_age_days, dom), timeout=4)
            except asyncio.TimeoutError:
                age = None
        _cache[dom] = age
        return DomainInfo(host=host, age_days=age)

    return list(await asyncio.gather(*(one(h) for h in hosts)))


def domain_score(domains: list[DomainInfo]) -> int | None:
    """0-100: newer domain = riskier. None if there were no scorable links."""
    ages = [d.age_days for d in domains if d.age_days is not None]
    if not ages:
        return None
    youngest = min(ages)
    if youngest < 30:
        return 95
    if youngest < 180:
        return 70
    if youngest < 365:
        return 40
    return 5
