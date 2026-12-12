"""
model2.py - non-AI product deal finder for Indian retailers.

Pipeline
  1. understand_product()  : brand / model / colour extraction (hyphens preserved) + query plan
  2. search_products()     : multi-provider URL discovery (never trusted for prices)
  3. search_deals()        : URL filtering -> pipelined page checks (start while search is still
                             running), JSON-LD -> metadata -> embedded-JSON price verification
  4. find_deals()          : public entry point (signature and return structure unchanged;
                             new keys were only ADDED to deal_results)

No AI / LLM calls, no paid APIs. Dependencies: requests, beautifulsoup4,
and (optional) ddgs.  Anti-bot pages (HTTP 403/429, CAPTCHAs) are reported,
never bypassed.  Retailer pages are only fetched if robots.txt allows it.
"""

import base64
import json
import os
import re
import threading
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from functools import lru_cache
from urllib.parse import (
    parse_qsl, quote, quote_plus, unquote, urlencode, urljoin, urlparse, urlunparse,
)

import requests
from bs4 import BeautifulSoup, SoupStrainer
from requests.adapters import HTTPAdapter

try:  # optional: one of several discovery providers
    from ddgs import DDGS
except Exception:  # pragma: no cover - depends on the environment
    DDGS = None


# =========================================================
# CONFIGURATION
# =========================================================

RETAILERS = {
    "amazon.in": "Amazon India",
    "flipkart.com": "Flipkart",
    "croma.com": "Croma",
    "reliancedigital.in": "Reliance Digital",
    "vijaysales.com": "Vijay Sales",
}

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-IN,en;q=0.9",
}

CONNECT_TIMEOUT = 3            # seconds to open a connection
REQUEST_TIMEOUT = 6            # seconds to wait for data on retailer pages
SEARCH_TIMEOUT = 6             # seconds for search-engine requests
MAX_RESULTS_PER_QUERY = 15
MAX_PAGES_TO_CHECK = 10
MAX_PAGES_PER_STORE = 3        # keeps discovery diverse across retailers
MAX_WORKERS = 8                # concurrent page checks
MAX_SEARCH_WORKERS = 3         # concurrent search queries (kept low on purpose)
SEARCH_TIME_BUDGET = 12        # seconds for the main search wave
SEARCH_FALLBACK_BUDGET = 8     # seconds for the fallback query (only if the main wave found nothing)
SITE_SEARCH_TIME_BUDGET = 8    # seconds for the retailer on-site search phase
PAGE_TIME_BUDGET = 20         # max seconds to wait for page checks once discovery has ended
TOTAL_TIME_BUDGET = 20         # hard cap for one find_deals() call (unfinished pages are reported)
ENOUGH_STORES = 4              # stop searching once this many retailers are covered / resolved
MAX_PAGE_BYTES = 3_000_000
PROVIDER_ERROR_LIMIT = 2       # consecutive hard errors before a provider is skipped
PRICE_SANITY_RATIO = 0.25      # verified price below 25% of found price => suspicious
DDGS_MAX_ATTEMPTS = 2          # backends tried per query inside the ddgs library provider

# Direct HTML scraping of search-result pages is a grey area for some engines'
# terms of service.  Set to False to use only the `ddgs` package.
# HTML providers are only used when ddgs is missing/erroring or nothing at all was found.
ENABLE_HTML_SEARCH_PROVIDERS = True
# Retailer on-site search pages (only used if search engines found nothing,
# and only if the retailer's robots.txt permits it).
ENABLE_RETAILER_SITE_SEARCH = True
# Look for prices in embedded JSON (__NEXT_DATA__, window.__X__ = {...}) when JSON-LD
# and metadata did not give a matching product.
ENABLE_EMBEDDED_JSON = True
EMBEDDED_NODE_LIMIT = 60_000

# ---- caching (in-process, optionally persisted to a small JSON file) ----
CACHE_ENABLED = True
CACHE_PERSIST = True           # set False to keep the cache in memory only
CACHE_FILE = os.path.join(os.path.expanduser("~"), ".cache", "model2", "deal_cache.json")
SEARCH_CACHE_TTL = 15 * 60     # seconds a search query's retailer URLs are reused
PRODUCT_CACHE_TTL = 10 * 60    # seconds a verified product page result is reused
NEGATIVE_CACHE_TTL = 5 * 60    # seconds a blocked / mismatched / no-price result is remembered
ROBOTS_CACHE_TTL = 60 * 60     # seconds a parsed robots.txt is reused in-process
NEGATIVE_CACHE_CODES = {"blocked", "not_found", "title_mismatch", "no_price", "unavailable", "robots"}

DDGS_BACKENDS = ("auto", "brave", "bing")

# Words that add little value when comparing product titles.
GENERIC_WORDS = {
    "buy", "online", "india", "price", "offer", "offers",
    "with", "for", "the", "and", "new", "latest",
    "headphone", "headphones", "earphone", "earphones", "headset",
    "wireless", "bluetooth", "product", "in", "ear", "over",
}

KNOWN_BRANDS = {
    "sony", "samsung", "apple", "boat", "jbl", "oneplus", "realme", "xiaomi",
    "redmi", "poco", "noise", "sennheiser", "bose", "lg", "hp", "dell",
    "lenovo", "asus", "acer", "msi", "oppo", "vivo", "motorola", "google",
    "canon", "nikon", "philips", "panasonic", "whirlpool", "bosch", "anker",
    "boult", "zebronics", "skullcandy", "marshall", "logitech", "razer",
    "hyperx", "microsoft", "amazfit", "fitbit", "garmin", "nothing",
}
# Brand names that are also ordinary words: never used as "this is another brand" evidence.
AMBIGUOUS_BRANDS = {"nothing", "noise"}

CATEGORY_KEYWORDS = [
    ("headphones", {"headphone", "headphones", "headset", "earphone", "earphones", "earbuds", "neckband"}),
    ("smartphone", {"phone", "smartphone", "mobile"}),
    ("laptop", {"laptop", "notebook"}),
    ("smartwatch", {"smartwatch", "watch"}),
    ("television", {"tv", "television"}),
]

# Accessories / conditions that must not be mistaken for the product itself.
STRONG_ACCESSORY_WORDS = {
    "replacement", "compatible", "earpad", "earpads", "pad", "pads", "cushion",
    "cushions", "protector", "tempered", "silicone", "pouch", "sleeve", "skin",
    "strap", "adapter",
}
WEAK_ACCESSORY_WORDS = {"case", "cover", "cable", "charger", "stand", "holder", "dock", "kit"}
CONDITION_PHRASES = (
    "refurbished", "renewed", "pre-owned", "preowned", "pre owned",
    "second hand", "secondhand", "open box", "openbox",
)
VARIANT_WORDS = {"pro", "plus", "max", "ultra", "mini", "lite", "fe", "se", "neo", "turbo", "edge"}

# Colour words (single tokens).  Used for variant reporting and colour de-duplication only;
# exact MODEL matching is never relaxed.
COLOR_WORDS = frozenset({
    "black", "white", "blue", "midnight", "navy", "silver", "grey", "gray", "red", "green",
    "pink", "purple", "beige", "cream", "gold", "golden", "rose", "lavender", "yellow",
    "orange", "brown", "titanium", "graphite", "charcoal", "violet", "teal", "maroon",
    "olive", "ivory", "coral", "starlight", "bronze", "copper", "lilac", "mint",
    "turquoise", "cyan", "magenta",
})
STORE_NOISE_WORDS = frozenset({
    "amazon", "in", "flipkart", "com", "croma", "reliance", "digital", "vijay", "sales",
    "buy", "online", "india", "price", "at", "best", "dp", "p", "itm",
})

# URL shapes that look like product pages.
PRODUCT_URL_PATTERNS = {
    "Amazon India": re.compile(r"/(?:dp|gp/product)/[A-Z0-9]{10}", re.I),
    "Flipkart": re.compile(r"/p/itm[a-z0-9]+|[?&]pid=", re.I),
    "Croma": re.compile(r"/p/\d+", re.I),
    "Reliance Digital": re.compile(r"/p/\d+", re.I),
    "Vijay Sales": re.compile(r"/p/|/product/", re.I),
}

# Path segments that identify category / search / editorial / account pages (never scraped).
NON_PRODUCT_SEGMENTS = frozenset({
    "s", "search", "searchb", "b", "c", "pr", "browse", "category", "categories",
    "collection", "collections", "brand", "brands", "store", "stores", "blog", "blogs",
    "article", "articles", "news", "help", "customer", "offers", "offer", "deals", "deal",
    "compare", "review", "reviews", "product-reviews", "customer-reviews", "offer-listing",
    "wishlist", "cart", "login", "account", "sitemap", "about", "faq", "campaign",
    "campaigns", "landing", "bestsellers", "best-sellers", "new-releases", "buying-guide",
    "guides", "ask", "questions",
})

# Best-effort on-site search URLs (robots.txt is checked before use).
RETAILER_SEARCH_URLS = {
    "amazon.in": "https://www.amazon.in/s?k={q}",
    "flipkart.com": "https://www.flipkart.com/search?q={q}",
    "croma.com": "https://www.croma.com/searchB?q={q}&text={q}",
    "reliancedigital.in": "https://www.reliancedigital.in/search?q={q}",
    "vijaysales.com": "https://www.vijaysales.com/search/{q}",
}

AMAZON_ASIN_RE = re.compile(r"/(?:dp|gp/product)/([A-Za-z0-9]{10})")
MODEL_TOKEN_RE = re.compile(r"[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*")
SPEC_RE = re.compile(
    r"^\d+(?:GB|TB|MB|MP|MM|CM|MAH|HZ|KG|W|V|K|G|L|ML|INCH|IN|HR|HRS|ST|ND|RD|TH)$", re.I
)
NON_MODEL_RE = re.compile(
    r"^(?:WI-?FI|BLUETOOTH|BT|USB|USB-?C|HDMI|DDR|LPDDR|PCIE?|GEN|IP|ANC)-?\d+[A-Z]?$", re.I
)
TRACKING_PARAMS = {
    "fbclid", "gclid", "msclkid", "ref", "ref_", "cmpid", "affid", "srsltid",
    "otracker", "otracker1", "iid", "ssid", "srno",
}
CHALLENGE_MARKERS = (
    "captcha", "unusual traffic", "are you a robot", "robot check", "anomaly-modal",
    "verify you are human", "verify you are a human", "access denied",
    "type the characters you see", "enter the characters you see",
)

# Failure codes that mean "the page could not be checked" (as opposed to "checked, not a match").
UNCHECKED_CODES = {
    "blocked", "robots", "request_failed", "no_price", "http_error", "extraction_failed",
    "not_found", "timeout", "skipped_blocked", "unavailable",
}


# =========================================================
# GENERAL HELPERS
# =========================================================

def normalize(value):
    value = str(value or "").lower()
    value = re.sub(r"[^a-z0-9]+", " ", value)
    return re.sub(r"\s+", " ", value).strip()


def short_error(exc):
    text = str(exc).strip().replace("\n", " ")
    return f"{type(exc).__name__}: {text[:150]}" if text else type(exc).__name__


def retailer_for_url(url):
    try:
        host = (urlparse(url).hostname or "").lower()
        for domain, name in RETAILERS.items():
            if host == domain or host.endswith("." + domain):
                return name
    except Exception:
        pass
    return None


def is_allowed_retailer(url):
    return retailer_for_url(url) is not None


def _is_tracking_param(key):
    key = key.lower()
    return key.startswith(("utm_", "gad_")) or key in TRACKING_PARAMS


def clean_url(url):
    """
    Canonicalise a URL: drop fragments, credentials and tracking parameters.
    Amazon URLs collapse to /dp/<ASIN>; Flipkart keeps only pid/lid/marketplace.
    Other query parameters are retained because some product URLs need them.
    """
    try:
        parsed = urlparse(str(url).strip())
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            return None

        host = (parsed.hostname or "").lower()
        path = parsed.path or "/"
        items = parse_qsl(parsed.query, keep_blank_values=False)

        if host == "amazon.in" or host.endswith(".amazon.in"):
            match = AMAZON_ASIN_RE.search(path)
            if match:
                return urlunparse((parsed.scheme, host, f"/dp/{match.group(1).upper()}", "", "", ""))

        if host == "flipkart.com" or host.endswith(".flipkart.com"):
            keep = [(k, v) for k, v in items if k.lower() in {"pid", "lid", "marketplace"}]
        else:
            keep = [(k, v) for k, v in items if not _is_tracking_param(k)]

        return urlunparse((parsed.scheme, host, path, "", urlencode(keep), ""))
    except Exception:
        return None


def is_product_like_url(url):
    store = retailer_for_url(url)
    pattern = PRODUCT_URL_PATTERNS.get(store)
    return bool(pattern and pattern.search(url))


def classify_url(url):
    """
    'non_product' : category / search / editorial / account page (never scraped)
    'product'     : matches the retailer's product-page URL shape
    'unknown'     : neither (only used as a fallback if a retailer has nothing better)
    """
    try:
        parsed = urlparse(url)
    except Exception:
        return "unknown"
    if parsed.path in ("", "/"):
        return "non_product"
    segments = [s for s in parsed.path.lower().split("/") if s]
    if any(segment in NON_PRODUCT_SEGMENTS for segment in segments):
        return "non_product"
    return "product" if is_product_like_url(url) else "unknown"


def parse_price(value):
    if value is None:
        return None

    if isinstance(value, (int, float)):
        price = float(value)
        return price if price > 0 else None

    text = str(value).replace(",", "").strip()
    match = re.search(r"\d+(?:\.\d{1,2})?", text)

    if not match:
        return None

    try:
        price = float(match.group())
        return price if price > 0 else None
    except (TypeError, ValueError):
        return None


# =========================================================
# CACHE (short-lived, thread-safe, optionally persisted)
# =========================================================

class _TTLCache:
    """Small TTL cache.  Values must be JSON-serialisable (they may be persisted)."""

    def __init__(self):
        self._lock = threading.Lock()
        self._data = {}
        self._loaded = False
        self._dirty = False

    def _load_locked(self):
        if self._loaded:
            return
        self._loaded = True
        if not (CACHE_PERSIST and CACHE_FILE):
            return
        try:
            with open(CACHE_FILE, "r", encoding="utf-8") as handle:
                raw = json.load(handle)
        except (OSError, ValueError):
            return
        now = time.time()
        if isinstance(raw, dict):
            for key, entry in raw.items():
                if (isinstance(entry, dict) and "value" in entry
                        and float(entry.get("expires", 0)) > now):
                    self._data[key] = entry

    def get(self, key):
        """Return (value, age_seconds) or None."""
        if not CACHE_ENABLED:
            return None
        with self._lock:
            self._load_locked()
            entry = self._data.get(key)
            if not entry:
                return None
            now = time.time()
            if float(entry["expires"]) <= now:
                self._data.pop(key, None)
                self._dirty = True
                return None
            return entry["value"], max(0.0, now - float(entry.get("stored", now)))

    def set(self, key, value, ttl):
        if not CACHE_ENABLED or ttl <= 0:
            return
        with self._lock:
            self._load_locked()
            now = time.time()
            self._data[key] = {"value": value, "stored": now, "expires": now + ttl}
            self._dirty = True

    def flush(self):
        if not (CACHE_ENABLED and CACHE_PERSIST and CACHE_FILE):
            return
        with self._lock:
            self._load_locked()
            if not self._dirty:
                return
            now = time.time()
            self._data = {k: v for k, v in self._data.items() if float(v["expires"]) > now}
            snapshot = dict(self._data)
            self._dirty = False
        try:
            os.makedirs(os.path.dirname(CACHE_FILE), exist_ok=True)
            tmp_path = f"{CACHE_FILE}.{os.getpid()}.tmp"
            with open(tmp_path, "w", encoding="utf-8") as handle:
                json.dump(snapshot, handle)
            os.replace(tmp_path, CACHE_FILE)
        except (OSError, TypeError, ValueError):
            pass  # caching is best-effort

    def clear(self):
        with self._lock:
            self._data = {}
            self._loaded = True
            self._dirty = False
        if CACHE_PERSIST and CACHE_FILE:
            try:
                os.remove(CACHE_FILE)
            except OSError:
                pass


_CACHE = _TTLCache()


def clear_cache():
    """Forget all cached search and product results (memory and disk)."""
    _CACHE.clear()


# =========================================================
# PRODUCT / MODEL MATCHING
# =========================================================

def product_tokens(value):
    return {
        token for token in normalize(value).split()
        if token and token not in GENERIC_WORDS
    }


def extract_model_tokens(value):
    """
    Return likely model identifiers in order of appearance, preserving hyphens
    and upper-casing them, e.g. "Sony WH-CH720N headphones" -> ["WH-CH720N"].
    Storage sizes (256GB), ordinals (12th) and feature names (WiFi6, IP67)
    are ignored.
    """
    found = []
    for match in MODEL_TOKEN_RE.finditer(str(value or "")):
        token = match.group().upper()
        compact = token.replace("-", "")
        if len(compact) < 4:
            continue
        if not (re.search(r"[A-Z]", compact) and re.search(r"\d", compact)):
            continue
        if SPEC_RE.match(compact) or NON_MODEL_RE.match(token):
            continue
        if token not in found:
            found.append(token)
    return found


@lru_cache(maxsize=256)
def model_regex(model):
    """
    Regex that matches the model with or without separators
    (WH-CH720N, WH CH720N, WHCH720N) but not as part of a longer identifier
    (WH-CH720NB, XWH-CH720N).
    """
    compact = re.sub(r"[^A-Za-z0-9]", "", str(model))
    body = r"[\s\-_/]{0,2}".join(re.escape(ch) for ch in compact)
    return re.compile(r"(?<![A-Za-z0-9])" + body + r"(?![A-Za-z0-9])", re.IGNORECASE)


def _url_text(url):
    try:
        parsed = urlparse(url or "")
        return f"{parsed.path} {parsed.query}".replace("/", " ")
    except Exception:
        return ""


def detect_brand(product):
    for token in normalize(product).split():
        if token in KNOWN_BRANDS:
            return token.title() if len(token) > 3 else token.upper()
    return None


def detect_colours(text):
    """Colour words in order of appearance, lower-case, de-duplicated."""
    return [t for t in dict.fromkeys(normalize(text).split()) if t in COLOR_WORDS]


def detect_variant(title, url=""):
    """First run of adjacent colour words in the title (else the URL), title-cased, or None."""
    for source in (title, _url_text(url)):
        run = []
        for token in normalize(source).split():
            if token in COLOR_WORDS:
                run.append(token)
                if len(run) >= 3:
                    break
            elif run:
                break
        if run:
            return " ".join(t.title() for t in run)
    return None


def _condition_or_accessory_reason(requested, candidate_title, haystack, model_match=None):
    requested_lower = str(requested).lower()
    haystack_lower = haystack.lower()
    requested_tokens = set(normalize(requested).split())
    haystack_tokens = set(normalize(haystack).split())

    for phrase in CONDITION_PHRASES:
        if phrase in haystack_lower and phrase not in requested_lower:
            return f"listing appears to be {phrase}"
    if "used" in haystack_tokens and "used" not in requested_tokens:
        return "listing appears to be used"

    strong = (haystack_tokens & STRONG_ACCESSORY_WORDS) - requested_tokens
    if strong:
        return f"accessory keyword '{sorted(strong)[0]}'"

    weak = (haystack_tokens & WEAK_ACCESSORY_WORDS) - requested_tokens
    if weak:
        if model_match is None:
            return f"accessory keyword '{sorted(weak)[0]}'"
        before = candidate_title[max(0, model_match.start() - 40):model_match.start()].lower()
        if re.search(r"\b(?:for|fits?|compatible with)\b", before):
            return f"accessory for the product ('{sorted(weak)[0]}')"
    return None


def title_match_reason(requested, candidate, url=""):
    """Return (matches: bool, reason: str). The reason explains any rejection."""
    requested = str(requested or "")
    candidate = str(candidate or "")

    if not requested.strip() or not candidate.strip():
        return False, "empty title"

    haystack = f"{candidate} {_url_text(url)}"
    requested_models = extract_model_tokens(requested)

    if requested_models:
        match = None
        for model in requested_models:
            match = model_regex(model).search(candidate)
            if match:
                break
        if match is None:  # fall back to the URL slug (some titles omit the model)
            for model in requested_models:
                if model_regex(model).search(haystack):
                    break
            else:
                return False, f"model {', '.join(requested_models)} not found in title"
        reason = _condition_or_accessory_reason(requested, candidate, haystack, match)
        return (False, reason) if reason else (True, "model matched")

    requested_tokens = product_tokens(requested)
    if not requested_tokens:
        return False, "requested product has no usable words"

    haystack_tokens = product_tokens(haystack)
    overlap = len(requested_tokens & haystack_tokens) / len(requested_tokens)
    if overlap < 0.7:
        return False, f"only {overlap:.0%} of requested words found in title"

    missing_numeric = {t for t in requested_tokens if re.search(r"\d", t)} - haystack_tokens
    if missing_numeric:
        return False, f"missing '{sorted(missing_numeric)[0]}' from title"

    extra_variant = (haystack_tokens & VARIANT_WORDS) - set(normalize(requested).split())
    if extra_variant:
        return False, f"different variant ('{sorted(extra_variant)[0]}')"

    reason = _condition_or_accessory_reason(requested, candidate, haystack)
    return (False, reason) if reason else (True, "title matched")


def product_title_matches(requested, candidate, url=""):
    return title_match_reason(requested, candidate, url)[0]


# =========================================================
# PRE-SCRAPE URL FILTERING
# =========================================================

def prefilter_candidate(product, item):
    """
    Cheap relevance check on a discovered URL BEFORE it is fetched, using only the
    search result's title/snippet and the URL slug.  It can only reject; acceptance
    still needs the full page-level verification.
    Returns (ok, reason, relaxable).  `relaxable` marks "looks unrelated" rejections that
    may be retried as a last resort if nothing else survives.
    """
    title = item.get("title") or ""
    snippet = item.get("snippet") or ""
    url = item["url"]
    url_text = _url_text(url)
    text = f"{title} {snippet} {url_text}"
    has_text = bool(title.strip() or snippet.strip() or "-" in urlparse(url).path)

    models = extract_model_tokens(product)
    if models:
        title_match = None
        for model in models:
            title_match = model_regex(model).search(title)
            if title_match:
                break
        text_hit = title_match is not None or any(model_regex(m).search(text) for m in models)
        if not text_hit:
            if has_text:
                return False, f"unrelated listing (model {models[0]} not in search title/URL)", True
            return True, "", False  # opaque URL, nothing to judge by: let the page decide
        if title.strip():
            reason = _condition_or_accessory_reason(product, title, f"{title} {url_text}", title_match)
            if reason:
                return False, f"{reason} (from search title)", False
        return True, "", False

    requested_tokens = product_tokens(product)
    hay_words = set(normalize(text).split())
    if has_text and requested_tokens:
        overlap = len(requested_tokens & product_tokens(text)) / len(requested_tokens)
        if overlap < 0.5:
            return False, f"unrelated listing (only {overlap:.0%} of requested words in search title/URL)", True

    brand = detect_brand(product)
    if brand and has_text:
        brand_l = brand.lower()
        others = (KNOWN_BRANDS & hay_words) - AMBIGUOUS_BRANDS - {brand_l}
        if brand_l not in hay_words and others:
            return False, f"different brand ('{sorted(others)[0]}')", False

    if title.strip():
        reason = _condition_or_accessory_reason(product, title, f"{title} {url_text}")
        if reason:
            return False, f"{reason} (from search title)", False
    return True, "", False


def family_key(item, requested_colours):
    """
    Identity of a listing ignoring colour (when the user did not ask for one), so that
    colour variants of the same product at one retailer are not all fetched.
    Falls back to the URL itself when there is too little text to be confident.
    """
    base = item.get("title") or _url_text(item["url"])
    tokens = set()
    for token in product_tokens(base):
        if token in STORE_NOISE_WORDS:
            continue
        if not requested_colours and token in COLOR_WORDS:
            continue
        if len(token) >= 8 and re.search(r"\d", token):  # ASIN / itm id / numeric id
            continue
        tokens.add(token)
    if len(tokens) < 3:
        return item["url"]
    return f"{item.get('store')}|{' '.join(sorted(tokens))}"


# =========================================================
# HTTP + ROBOTS.TXT
# =========================================================

_THREAD_LOCAL = threading.local()


def _session():
    """One pooled requests.Session per thread: keeps TLS connections alive between requests."""
    session = getattr(_THREAD_LOCAL, "session", None)
    if session is None:
        session = requests.Session()
        session.headers.update(HEADERS)
        adapter = HTTPAdapter(pool_connections=8, pool_maxsize=8, max_retries=0)
        session.mount("https://", adapter)
        session.mount("http://", adapter)
        _THREAD_LOCAL.session = session
    return session


def http_get_text(url, read_timeout=REQUEST_TIMEOUT, params=None,
                  max_bytes=MAX_PAGE_BYTES, total_timeout=10):
    """GET with bounded size/time. Returns dict(status, url, content_type, text)."""
    started = time.monotonic()
    response = _session().get(
        url,
        params=params,
        timeout=(CONNECT_TIMEOUT, read_timeout),
        allow_redirects=True,
        stream=True,
    )
    try:
        chunks, size = [], 0
        for chunk in response.iter_content(chunk_size=65536):
            if not chunk:
                continue
            chunks.append(chunk)
            size += len(chunk)
            if size >= max_bytes or time.monotonic() - started > total_timeout:
                break
        text = b"".join(chunks).decode("utf-8", errors="replace")
        return {
            "status": response.status_code,
            "url": response.url,
            "content_type": response.headers.get("Content-Type", ""),
            "text": text,
        }
    finally:
        response.close()


def has_challenge_markers(text):
    sample = (text or "")[:30000].lower()
    return any(marker in sample for marker in CHALLENGE_MARKERS)


_ROBOTS_CACHE = {}
_ROBOTS_LOCK = threading.Lock()
_ROBOTS_HOST_LOCKS = {}


def _parse_robots(text):
    """Rules for the '*' group as (is_allow, compiled_regex, specificity)."""
    rules, agents, in_star, last_was_agent = [], [], False, False
    for line in text.splitlines():
        line = line.split("#", 1)[0].strip()
        if ":" not in line:
            continue
        field, value = (part.strip() for part in line.split(":", 1))
        field = field.lower()
        if field == "user-agent":
            if not last_was_agent:
                agents = []
            agents.append(value.lower())
            in_star = "*" in agents
            last_was_agent = True
            continue
        last_was_agent = False
        if field in ("allow", "disallow") and in_star and value:
            pattern = re.escape(value).replace(r"\*", ".*")
            if pattern.endswith(r"\$"):
                pattern = pattern[:-2] + "$"
            try:
                rules.append((field == "allow", re.compile(pattern), len(value)))
            except re.error:
                continue
    return rules


def _robots_permits(rules, target):
    best = None
    for allow, regex, length in rules:
        if regex.match(target):
            if best is None or length > best[0] or (length == best[0] and allow and not best[1]):
                best = (length, allow)
    return best is None or best[1]


def _load_robots(origin):
    try:
        response = _session().get(
            origin + "/robots.txt", timeout=(CONNECT_TIMEOUT, REQUEST_TIMEOUT)
        )
    except requests.RequestException as exc:
        return {"state": "unreachable", "detail": short_error(exc), "rules": []}
    if response.status_code == 200:
        return {"state": "rules", "detail": "", "rules": _parse_robots(response.text[:500_000])}
    if 400 <= response.status_code < 500:  # RFC 9309: no robots file => no restrictions
        return {"state": "allow_all", "detail": "", "rules": []}
    return {"state": "unreachable", "detail": f"HTTP {response.status_code}", "rules": []}


def robots_allowed(url):
    """Return (allowed, reason). Supports * and $ wildcards, longest match wins."""
    try:
        parsed = urlparse(url)
        origin = f"{parsed.scheme}://{parsed.netloc}"
        with _ROBOTS_LOCK:
            host_lock = _ROBOTS_HOST_LOCKS.setdefault(origin, threading.Lock())
        with host_lock:
            with _ROBOTS_LOCK:
                entry = _ROBOTS_CACHE.get(origin)
            if entry is not None:
                ttl = 300 if entry["state"] == "unreachable" else ROBOTS_CACHE_TTL
                if time.monotonic() - entry["loaded_at"] > ttl:
                    entry = None
            if entry is None:
                entry = _load_robots(origin)
                entry["loaded_at"] = time.monotonic()
                with _ROBOTS_LOCK:
                    _ROBOTS_CACHE[origin] = entry
        if entry["state"] == "unreachable":
            return False, f"robots.txt unreachable ({entry['detail']}); skipped to be safe"
        target = (parsed.path or "/") + (f"?{parsed.query}" if parsed.query else "")
        if _robots_permits(entry["rules"], target):
            return True, ""
        return False, "disallowed by robots.txt"
    except Exception as exc:
        return False, f"robots.txt check failed ({short_error(exc)}); skipped to be safe"


def prefetch_robots():
    """Warm the robots.txt cache for every retailer in the background (overlaps with search)."""
    def _warm(domain):
        robots_allowed(f"https://www.{domain}/")

    pool = ThreadPoolExecutor(max_workers=len(RETAILERS))
    for domain in RETAILERS:
        pool.submit(_warm, domain)
    pool.shutdown(wait=False)


# =========================================================
# SEARCH PROVIDERS (discovery only - never a source of prices)
# =========================================================

class SearchProviderError(Exception):
    pass


class SearchProviderState:
    """Thread-safe circuit breaker so a blocked provider is not retried endlessly."""

    def __init__(self):
        self._lock = threading.Lock()
        self._errors = defaultdict(int)
        self._disabled = set()

    def is_disabled(self, name):
        with self._lock:
            return name in self._disabled

    def record_success(self, name):
        with self._lock:
            self._errors[name] = 0

    def record_error(self, name):
        """Returns True if this error just disabled the provider."""
        with self._lock:
            self._errors[name] += 1
            if self._errors[name] >= PROVIDER_ERROR_LIMIT and name not in self._disabled:
                self._disabled.add(name)
                return True
            return False


def unwrap_search_redirect(href):
    """Resolve DuckDuckGo / Bing / Google redirect links to the real target URL."""
    try:
        parsed = urlparse(href)
        host = (parsed.hostname or "").lower()
        query = dict(parse_qsl(parsed.query))
        if host.endswith("duckduckgo.com") and parsed.path.startswith("/l") and query.get("uddg"):
            return query["uddg"]
        if host.endswith("bing.com") and parsed.path.startswith("/ck/") and query.get("u", "").startswith("a1"):
            token = query["u"][2:]
            token += "=" * (-len(token) % 4)
            return base64.urlsafe_b64decode(token).decode("utf-8")
        if host.endswith("google.com") and parsed.path == "/url":
            return query.get("q") or query.get("url") or href
    except Exception:
        pass
    return href


def links_from_html(html, base_url, store_filter=None):
    """Every retailer link on a page (search-result or retailer search page)."""
    soup = BeautifulSoup(html or "", "html.parser", parse_only=SoupStrainer("a", href=True))
    items = []
    for anchor in soup.find_all("a", href=True):
        href = unwrap_search_redirect(urljoin(base_url, anchor["href"]))
        url = clean_url(href)
        if not url or not is_allowed_retailer(url):
            continue
        if store_filter and retailer_for_url(url) != store_filter:
            continue
        items.append({"title": anchor.get_text(" ", strip=True)[:200], "url": url, "snippet": ""})
    return items


def _html_provider(name, endpoint, params):
    response = http_get_text(endpoint, SEARCH_TIMEOUT, params=params, max_bytes=1_500_000, total_timeout=8)
    status = response["status"]
    if status in (202, 403, 429, 503):
        raise SearchProviderError(f"{name} blocked or rate-limited the request (HTTP {status}); not bypassed")
    if status >= 400:
        raise SearchProviderError(f"{name} returned HTTP {status}")
    items = links_from_html(response["text"], response["url"])
    if not items and has_challenge_markers(response["text"]):
        raise SearchProviderError(f"{name} returned a bot-check page; not bypassed")
    return items


def _search_ddgs_library(query, deadline):
    if DDGS is None:
        raise SearchProviderError("ddgs package is not installed (pip install ddgs)")
    hard_error = None
    attempts = 0
    for backend in DDGS_BACKENDS:
        if attempts >= DDGS_MAX_ATTEMPTS or deadline - time.monotonic() < 1.5:
            break
        attempts += 1
        try:
            with DDGS(timeout=SEARCH_TIMEOUT) as client:
                results = list(client.text(
                    query,
                    region="in-en",
                    safesearch="off",
                    max_results=MAX_RESULTS_PER_QUERY,
                    backend=backend,
                ) or [])
            if results:
                return results
        except Exception as exc:
            if "no results" not in str(exc).lower():
                hard_error = f"{backend}: {short_error(exc)}"
    if hard_error:
        raise SearchProviderError(hard_error)
    return []


def _search_duckduckgo_html(query, deadline):
    return _html_provider("duckduckgo_html", "https://html.duckduckgo.com/html/", {"q": query, "kl": "in-en"})


def _search_bing_html(query, deadline):
    return _html_provider("bing_html", "https://www.bing.com/search",
                          {"q": query, "cc": "IN", "setlang": "en-IN", "count": 30})


def _search_brave_html(query, deadline):
    return _html_provider("brave_html", "https://search.brave.com/search", {"q": query, "source": "web"})


def _search_mojeek_html(query, deadline):
    return _html_provider("mojeek_html", "https://www.mojeek.com/search", {"q": query})


def _active_providers():
    providers = []
    if DDGS is not None:
        providers.append(("ddgs", _search_ddgs_library))
    if ENABLE_HTML_SEARCH_PROVIDERS:
        providers += [
            ("duckduckgo_html", _search_duckduckgo_html),
            ("bing_html", _search_bing_html),
            ("brave_html", _search_brave_html),
            ("mojeek_html", _search_mojeek_html),
        ]
    return providers


def _normalize_results(raw_results):
    items = []
    for raw in raw_results or []:
        if not isinstance(raw, dict):
            continue
        href = raw.get("url") or raw.get("href") or raw.get("link") or ""
        url = clean_url(unwrap_search_redirect(str(href)))
        if not url or not is_allowed_retailer(url):
            continue
        items.append({
            "title": raw.get("title") or "",
            "url": url,
            "snippet": raw.get("snippet") or raw.get("body") or "",
        })
    return items


def _run_query(query, state, deadline, skip=None, force_html=False):
    """
    Try providers in order until one yields retailer URLs. Never raises.
    ddgs goes first.  The HTML providers are a fallback: they are only tried if ddgs is
    missing / erroring, or `force_html` is set (nothing found at all).  An empty-but-healthy
    ddgs answer does not trigger four more slow requests.
    """
    outcome = {"query": query, "items": [], "provider": None, "warnings": [],
               "cached": False, "skipped": False}
    try:
        if skip is not None and skip():
            outcome["skipped"] = True
            return outcome

        hit = _CACHE.get(f"search|{query}")
        if hit:
            value, _age = hit
            outcome["items"] = [dict(i) for i in value.get("items", [])]
            outcome["provider"] = value.get("provider")
            outcome["cached"] = True
            if outcome["items"]:
                return outcome

        html_allowed = bool(force_html) or DDGS is None
        for name, provider in _active_providers():
            if name != "ddgs" and not html_allowed:
                continue
            if time.monotonic() >= deadline:
                outcome["warnings"].append({"backend": name, "query": query,
                                            "error": "Search time budget exhausted"})
                break
            if skip is not None and skip():
                outcome["skipped"] = True
                break
            if state.is_disabled(name):
                if name == "ddgs":
                    html_allowed = True
                continue
            try:
                items = _normalize_results(provider(query, deadline))
            except Exception as exc:
                message = str(exc) if isinstance(exc, SearchProviderError) else short_error(exc)
                outcome["warnings"].append({"backend": name, "query": query, "error": message[:220]})
                if state.record_error(name):
                    outcome["warnings"].append({
                        "backend": name,
                        "error": "Disabled for the rest of this search after repeated failures",
                    })
                if name == "ddgs":
                    html_allowed = True  # ddgs is failing: fall back to the HTML providers
                continue
            if items:
                state.record_success(name)
                outcome["items"], outcome["provider"] = items, name
                _CACHE.set(f"search|{query}", {"provider": name, "items": items}, SEARCH_CACHE_TTL)
                break
            outcome["warnings"].append({"backend": name, "query": query,
                                        "error": "No supported-retailer URLs in the results"})
    except Exception as exc:  # defensive: a query must never crash discovery
        outcome["warnings"].append({"backend": "internal", "query": query, "error": short_error(exc)})
    return outcome


def _run_queries(queries, state, deadline, force_html=False):
    if not queries:
        return []
    outcomes = []
    executor = ThreadPoolExecutor(max_workers=min(MAX_SEARCH_WORKERS, len(queries)))
    try:
        futures = [executor.submit(_run_query, q, state, deadline, None, force_html) for q in queries]
        for query, future in zip(queries, futures):
            try:
                outcomes.append(future.result(timeout=max(1.0, deadline - time.monotonic() + SEARCH_TIMEOUT)))
            except Exception as exc:
                outcomes.append({"query": query, "items": [], "provider": None, "cached": False,
                                 "skipped": False,
                                 "warnings": [{"backend": "internal", "query": query,
                                               "error": short_error(exc)}]})
    finally:
        executor.shutdown(wait=False, cancel_futures=True)
    return outcomes


def _retailer_site_search(domain, query):
    """Search one retailer's own site (robots.txt permitting). Returns (items, warnings)."""
    store = RETAILERS[domain]
    template = RETAILER_SEARCH_URLS[domain]
    encoded = quote(query) if domain == "vijaysales.com" else quote_plus(query)
    url = template.format(q=encoded)
    label = f"{store} site search"

    allowed, reason = robots_allowed(url)
    if not allowed:
        return [], [{"backend": "retailer_site_search", "query": query, "error": f"{store}: {reason}"}]
    try:
        response = http_get_text(url, REQUEST_TIMEOUT, max_bytes=2_000_000, total_timeout=8)
    except Exception as exc:
        return [], [{"backend": "retailer_site_search", "query": query,
                     "error": f"{label} failed: {short_error(exc)}"}]

    status = response["status"]
    if status >= 400:
        return [], [{"backend": "retailer_site_search", "query": query,
                     "error": f"{label} returned HTTP {status} (anti-bot or error page; not bypassed)"}]

    items = [i for i in links_from_html(response["text"], response["url"], store_filter=store)
             if classify_url(i["url"]) == "product"][:5]
    if not items:
        hint = ("bot-check page" if has_challenge_markers(response["text"])
                else "no product links in the server-rendered HTML (page probably needs JavaScript)")
        return [], [{"backend": "retailer_site_search", "query": query, "error": f"{label}: {hint}"}]
    return items, []


# =========================================================
# STRUCTURED PRODUCT DATA EXTRACTION
# =========================================================

_PRODUCT_TYPES = {"product", "productgroup", "individualproduct", "productmodel"}


def walk_product_nodes(data):
    """Recursively find Product nodes in JSON-LD structures."""
    if isinstance(data, list):
        for item in data:
            yield from walk_product_nodes(item)

    elif isinstance(data, dict):
        item_type = data.get("@type", [])
        if isinstance(item_type, str):
            item_type = [item_type]

        types = {str(t).lower() for t in item_type}
        if types & _PRODUCT_TYPES:
            yield data

        for key in ("@graph", "mainEntity", "mainEntityOfPage", "itemListElement", "item", "hasVariant"):
            if key in data:
                yield from walk_product_nodes(data[key])


def get_offer_candidates(offers, inherited_currency=""):
    """Yield (offer_dict, currency), flattening AggregateOffer.offers."""
    if isinstance(offers, dict):
        currency = str(offers.get("priceCurrency") or inherited_currency or "")
        yield offers, currency
        if offers.get("offers"):
            yield from get_offer_candidates(offers["offers"], currency)
    elif isinstance(offers, list):
        for offer in offers:
            yield from get_offer_candidates(offer, inherited_currency)


def availability_state(availability):
    """True = purchasable, False = not purchasable, None = not stated."""
    text = str(availability or "").lower()
    if not text:
        return None
    if any(m in text for m in ("outofstock", "soldout", "discontinued", "preorder",
                               "presale", "backorder", "instoreonly")):
        return False
    if any(m in text for m in ("instock", "limitedavailability", "onlineonly")):
        return True
    return None


def _offer_price(offer, currency):
    price = parse_price(offer.get("price"))
    if price is None:
        price = parse_price(offer.get("lowPrice"))

    specs = offer.get("priceSpecification")
    specs = specs if isinstance(specs, list) else [specs]
    for spec in specs:
        if price is not None or not isinstance(spec, dict):
            continue
        price_type = str(spec.get("priceType") or "").lower()
        if any(m in price_type for m in ("listprice", "msrp", "strikethrough")):
            continue  # MRP / struck-through price is not the selling price
        price = parse_price(spec.get("price"))
        if not currency:
            currency = str(spec.get("priceCurrency") or "")
    return price, str(currency or "").upper()


def _seller_name(offer):
    seller = offer.get("seller")
    if isinstance(seller, dict):
        seller = seller.get("name")
    return str(seller).strip() if seller else None


def _candidate_from_product(product):
    usable = []
    for offer, currency in get_offer_candidates(product.get("offers")):
        price, currency = _offer_price(offer, currency)
        if price is None or currency != "INR":
            continue
        availability = str(offer.get("availability") or "")
        usable.append({
            "price": price,
            "availability": availability,
            "available": availability_state(availability),
            "seller": _seller_name(offer),
        })
    if not usable:
        return None

    purchasable = [u for u in usable if u["available"] is not False]
    best = min(purchasable or usable, key=lambda u: u["price"])
    return {
        "name": product.get("name"),
        "price": best["price"],
        "currency": "INR",
        "availability": best["availability"] or "Unknown",
        "available": best["available"],
        "seller": best["seller"],
        "source": "JSON-LD",
    }


def _jsonld_candidates(soup):
    candidates = []
    for script in soup.find_all("script", type="application/ld+json"):
        raw = script.string or script.get_text()
        if not raw:
            continue
        try:
            data = json.loads(raw, strict=False)
        except (json.JSONDecodeError, TypeError, ValueError):
            continue
        for product in walk_product_nodes(data):
            candidate = _candidate_from_product(product)
            if candidate:
                candidates.append(candidate)
    return candidates


def _pick_candidate(candidates, matcher=None, fallback_name=None):
    """First matching purchasable candidate; else first matching unavailable one."""
    unavailable_match = None
    for candidate in candidates:
        if not candidate.get("name"):
            candidate["name"] = fallback_name
        if matcher is not None and not matcher(candidate.get("name")):
            continue
        if candidate.get("available") is False:
            unavailable_match = unavailable_match or candidate
            continue
        return candidate
    return unavailable_match


def _page_title(soup):
    return (
        meta_content(soup, 'meta[property="og:title"]', 'meta[name="twitter:title"]',
                     'meta[itemprop="name"]')
        or (soup.title.get_text(" ", strip=True) if soup.title else None)
    )


def extract_jsonld_product(soup, matcher=None):
    return _pick_candidate(_jsonld_candidates(soup), matcher, _page_title(soup))


def meta_content(soup, *selectors):
    for selector in selectors:
        tag = soup.select_one(selector)
        if tag:
            value = tag.get("content") or tag.get("value") or tag.get("href")
            if value:
                return value.strip()
    return None


def extract_meta_product(soup):
    name = _page_title(soup)

    price_value = meta_content(
        soup,
        'meta[property="product:price:amount"]',
        'meta[property="og:price:amount"]',
        'meta[itemprop="price"]',
        'meta[name="twitter:data1"]',
    )

    currency = meta_content(
        soup,
        'meta[property="product:price:currency"]',
        'meta[property="og:price:currency"]',
        'meta[itemprop="priceCurrency"]',
    )

    # Don't infer a currency from a symbol or retailer domain.
    if not name or not price_value or str(currency or "").upper() != "INR":
        return None

    price = parse_price(price_value)
    if price is None:
        return None

    availability = meta_content(
        soup,
        'meta[property="product:availability"]',
        'meta[property="og:availability"]',
        'link[itemprop="availability"]',
        'meta[itemprop="availability"]',
    ) or ""

    return {
        "name": name,
        "price": price,
        "currency": "INR",
        "availability": availability or "Unknown",
        "available": availability_state(availability),
        "seller": None,
        "source": "Product metadata",
    }


# ---- fast HTML scanning: parse only the tiny part of the page that matters ----

_SCRIPT_RE = re.compile(r"<script\b([^>]*)>(.*?)</script\s*>", re.I | re.S)
_TAG_BODY = r"(?:[^>\"']|\"[^\"]*\"|'[^']*')*"       # quote-aware, so '>' inside attributes is safe
_META_RE = re.compile(r"<meta\b" + _TAG_BODY + ">", re.I)
_LINK_RE = re.compile(r"<link\b" + _TAG_BODY + ">", re.I)
_TITLE_RE = re.compile(r"<title\b[^>]*>(.*?)</title\s*>", re.I | re.S)
_INLINE_ASSIGN_RE = re.compile(r"(?:window|self|globalThis)\.[A-Za-z_$][\w$]*\s*=\s*(?=[\[{])")
_JSON_DECODER = json.JSONDecoder()


def build_light_soup(html):
    """
    Build a small document holding only <title>, <meta>, itemprop <link> and JSON-LD scripts.
    Parsing a multi-megabyte retail page with html.parser is CPU-bound (and the GIL serialises
    the worker threads); regex-slicing first makes parsing near-instant.
    """
    parts = []
    title = _TITLE_RE.search(html)
    if title:
        parts.append(f"<title>{title.group(1)}</title>")
    parts.extend(m.group(0) for m in _META_RE.finditer(html))
    parts.extend(m.group(0) for m in _LINK_RE.finditer(html) if "itemprop" in m.group(0).lower())
    for match in _SCRIPT_RE.finditer(html):
        if "ld+json" in match.group(1).lower():
            parts.append(f'<script type="application/ld+json">{match.group(2)}</script>')
    return BeautifulSoup("<html><head>" + "".join(parts) + "</head><body></body></html>", "html.parser")


_EMBED_NAME_KEYS = ("name", "title", "productName", "product_name")
_EMBED_PRICE_KEYS = ("sellingPrice", "offerPrice", "finalPrice", "salePrice", "specialPrice", "price")
_EMBED_CURRENCY_KEYS = ("priceCurrency", "currency", "currencyCode", "currency_code")
_EMBED_STOCK_KEYS = ("inStock", "in_stock", "isInStock", "available")


def _embedded_node_candidate(node):
    """
    A dict that carries a product name, a selling-price field and an explicit INR currency
    side by side.  MRP / list-price keys are deliberately not read.
    """
    name = next((node[k] for k in _EMBED_NAME_KEYS
                 if isinstance(node.get(k), str) and node[k].strip()), None)
    if not name:
        return None
    currency = next((str(node[k]) for k in _EMBED_CURRENCY_KEYS if isinstance(node.get(k), str)), "")

    price = None
    for key in _EMBED_PRICE_KEYS:
        value = node.get(key)
        if isinstance(value, bool):
            continue
        if isinstance(value, dict):
            nested_currency = str(value.get("currency") or value.get("currencyCode") or currency or "")
            candidate_price = parse_price(value.get("value", value.get("amount")))
            if candidate_price is not None and nested_currency.upper() == "INR":
                price = candidate_price
                break
        elif isinstance(value, (int, float, str)):
            candidate_price = parse_price(value)
            if candidate_price is not None and currency.upper() == "INR":
                price = candidate_price
                break
    if price is None:
        return None

    availability = str(node.get("availability") or "")
    state = availability_state(availability)
    for key in _EMBED_STOCK_KEYS:
        if isinstance(node.get(key), bool):
            state = node[key]
            availability = availability or ("InStock" if state else "OutOfStock")
            break
    return {
        "name": name.strip(),
        "price": price,
        "currency": "INR",
        "availability": availability or "Unknown",
        "available": state,
        "seller": None,
        "source": "Embedded JSON",
    }


def _walk_embedded(data, budget):
    stack = [data]
    while stack and budget[0] > 0:
        node = stack.pop()
        budget[0] -= 1
        if isinstance(node, dict):
            candidate = None
            node_type = node.get("@type")
            if node_type is not None:
                types = {str(t).lower() for t in (node_type if isinstance(node_type, list) else [node_type])}
                if types & _PRODUCT_TYPES:
                    candidate = _candidate_from_product(node)
            if candidate is None:
                candidate = _embedded_node_candidate(node)
            if candidate:
                candidate["source"] = "Embedded JSON"
                yield candidate
            stack.extend(v for v in node.values() if isinstance(v, (dict, list)))
        elif isinstance(node, list):
            stack.extend(v for v in node if isinstance(v, (dict, list)))


def extract_embedded_candidates(html):
    """
    Product candidates from JSON embedded in scripts (<script id="__NEXT_DATA__">,
    <script type="application/json">, window.__STATE__ = {...}).  Lowest-trust source:
    only used when JSON-LD / metadata gave no matching product, and the caller still
    requires an exact title/model match.
    """
    found, seen = [], set()
    budget = [EMBEDDED_NODE_LIMIT]

    def consume(data):
        for candidate in _walk_embedded(data, budget):
            key = (candidate.get("name"), candidate.get("price"))
            if key not in seen and len(found) < 300:
                seen.add(key)
                found.append(candidate)

    for match in _SCRIPT_RE.finditer(html):
        if budget[0] <= 0:
            break
        attrs, body = match.group(1).lower(), match.group(2)
        if len(body) < 50 or "ld+json" in attrs:
            continue
        if "json" in attrs or "__next_data__" in attrs:
            try:
                consume(json.loads(body))
            except (ValueError, TypeError, RecursionError):
                continue
        elif "price" in body or "Price" in body:
            for count, assign in enumerate(_INLINE_ASSIGN_RE.finditer(body)):
                if count >= 3:
                    break
                try:
                    data, _end = _JSON_DECODER.raw_decode(body, assign.end())
                except (ValueError, RecursionError):
                    continue
                consume(data)
    return found


def _extract_from_html(text, requested_product, final_url):
    """Pure parsing step (no network): verified price data for `requested_product`, or an error dict."""
    soup = build_light_soup(text)
    page_title = _page_title(soup)

    matcher = None
    if requested_product:
        matcher = lambda name: product_title_matches(requested_product, name, final_url)  # noqa: E731

    candidates = _jsonld_candidates(soup)          # preferred source
    meta_candidate = extract_meta_product(soup)    # fallback
    if meta_candidate:
        candidates.append(meta_candidate)

    chosen = _pick_candidate(candidates, matcher, page_title) if candidates else None

    if chosen is None and ENABLE_EMBEDDED_JSON:   # last resort: JSON embedded in scripts
        embedded = extract_embedded_candidates(text)
        if embedded:
            candidates.extend(embedded)
            chosen = _pick_candidate(embedded, matcher, page_title)

    if not candidates:
        if has_challenge_markers(text):
            return {"error": "Retailer served a bot-check page; not bypassed", "code": "blocked"}
        return {"error": "No verifiable INR product price found (no JSON-LD, metadata or embedded-JSON price)",
                "code": "no_price"}

    if chosen is None:
        seen = next((c["name"] for c in candidates if c.get("name")), page_title) or "unknown"
        if requested_product:
            _, why = title_match_reason(requested_product, seen, final_url)
        else:
            why = "no match"
        return {"error": f"Title/model mismatch: '{str(seen)[:90]}' ({why})", "code": "title_mismatch"}

    if chosen.get("available") is False:
        return {"error": f"Matching listing is not purchasable (availability: {chosen['availability']})",
                "code": "unavailable"}

    return dict(chosen)


def _extract_product_data_uncached(url, requested_product=None):
    allowed, reason = robots_allowed(url)
    if not allowed:
        return {"error": f"Skipped: {reason}", "code": "robots"}

    try:
        response = http_get_text(url, REQUEST_TIMEOUT)
    except Exception as exc:
        return {"error": f"Page request failed: {short_error(exc)}", "code": "request_failed"}

    try:
        status = response["status"]
        final_url = clean_url(response["url"])

        # Don't accept a redirect away from the retailer allowlist.
        if not final_url or not is_allowed_retailer(final_url):
            return {"error": "Retailer redirected to an unsupported domain", "code": "redirect"}

        if final_url != url:
            allowed, reason = robots_allowed(final_url)
            if not allowed:
                return {"error": f"Skipped after redirect: {reason}", "code": "robots"}

        if status in (403, 429):
            return {"error": f"Blocked by retailer (HTTP {status}); anti-bot protection is not bypassed",
                    "code": "blocked"}
        if status in (404, 410):
            return {"error": f"Page not found (HTTP {status})", "code": "not_found"}
        if status >= 400:
            return {"error": f"Retailer returned HTTP {status}", "code": "http_error"}

        content_type = response["content_type"].lower()
        if content_type and "html" not in content_type:
            return {"error": "Retailer did not return an HTML page", "code": "not_html"}

        data = _extract_from_html(response["text"], requested_product, final_url)
        if "error" in data:
            return data

        data.update({
            "url": final_url,
            "store": retailer_for_url(final_url),
            "checked_at": datetime.now(timezone.utc).isoformat(),
        })
        return data

    except Exception as exc:
        return {"error": f"Page extraction failed: {short_error(exc)}", "code": "extraction_failed"}


def extract_product_data(url, requested_product=None):
    """
    Fetch one retailer page and return verified INR price data, or {"error": ...}.
    If requested_product is given, only a Product whose title/model matches it
    is accepted (pages often embed related products too).
    Results are cached briefly (PRODUCT_CACHE_TTL; blocked / mismatched pages use
    NEGATIVE_CACHE_TTL) and flagged with from_cache=True when served from the cache.
    """
    url = clean_url(url)

    if not url or not is_allowed_retailer(url):
        return {"error": "URL is not from a supported retailer", "code": "unsupported"}

    cache_key = f"page|{normalize(requested_product)}|{url}"
    hit = _CACHE.get(cache_key)
    if hit:
        value, age = hit
        data = dict(value)
        data["from_cache"] = True
        data["cache_age_seconds"] = round(age)
        return data

    result = _extract_product_data_uncached(url, requested_product)

    if "error" not in result:
        _CACHE.set(cache_key, result, PRODUCT_CACHE_TTL)
    elif result.get("code") in NEGATIVE_CACHE_CODES:
        _CACHE.set(cache_key, result, NEGATIVE_CACHE_TTL)
    return result


# =========================================================
# PRODUCT UNDERSTANDING (NON-AI)
# =========================================================

def build_search_plan(info):
    """Queries to run: general, one OR-site query, one per retailer, one fallback."""
    product = info.get("product_name") or ""
    brand, model = info.get("brand"), info.get("model")
    core = f"{brand} {model}" if (brand and model) else product

    or_sites = " OR ".join(f"site:{domain}" for domain in RETAILERS)
    return {
        "core": core,
        "general": f"{core} price India",
        "or_site": f"{core} ({or_sites})",
        "per_store": {domain: f"{core} site:{domain}" for domain in RETAILERS},
        "fallback": f"{product} buy online India",
    }


def understand_product(product, found_price, budget, product_url=None):
    product = str(product or "").strip()
    models = extract_model_tokens(product)   # hyphens preserved, e.g. WH-CH720N
    words = set(normalize(product).split())

    category = next((name for name, keys in CATEGORY_KEYWORDS if words & keys), None)
    specifications = re.findall(r"\b\d+\s?(?:GB|TB|MP|MAH|INCH|HZ)\b", product, flags=re.I)
    colours = detect_colours(product)

    info = {
        "product_name": product,
        "brand": detect_brand(product),
        "model": models[0] if models else None,
        "category": category,
        "specifications": [s.upper() for s in specifications],
        "variant": " ".join(c.title() for c in colours) or None,   # requested colour, if any
        "search_queries": [],
        "user_product_url": product_url,
    }

    plan = build_search_plan(info)
    info["search_queries"] = (
        [plan["general"], plan["or_site"]]
        + list(plan["per_store"].values())
        + [plan["fallback"]]
    )
    return info


# =========================================================
# DISCOVERY ORCHESTRATION
# =========================================================

def _add_warning(warnings, seen, warning):
    key = (warning.get("backend"), warning.get("error"))
    if key not in seen:
        seen.add(key)
        warnings.append(warning)


def _absorb(discovered, items, provider, query):
    """Add new URLs to `discovered`; returns only the ones that were new."""
    new_items = []
    for item in items:
        url = item["url"]
        if url in discovered:
            continue
        discovered[url] = {
            "title": item.get("title") or "",
            "url": url,
            "snippet": item.get("snippet") or "",   # discovery hint only; never a price
            "store": retailer_for_url(url),
            "product_like": is_product_like_url(url),
            "discovered_via": provider,
            "query": query,
            "order": len(discovered),
        }
        new_items.append(discovered[url])
    return new_items


def search_products(product, product_info=None, on_items=None, stop_check=None, hard_deadline=None):
    """
    Multi-source discovery of retailer URLs.
      Main wave : general query, one OR-site query and one site: query per retailer, all in
                  one pool (no phase barriers).  Queries for retailers that are already
                  covered are skipped, and the wave ends as soon as enough retailers are
                  covered (ENOUGH_STORES) or `stop_check()` says so.
      Fallbacks : fallback query (HTML providers allowed) and retailer on-site search, only
                  if nothing at all was found.
    Results are URLs only. Search snippets are never treated as prices.
    `on_items(new_items)` is called (from the calling thread) as soon as new URLs arrive, so
    page checks can start while the search is still running.
    """
    info = product_info or understand_product(product, None, None)
    plan = build_search_plan(info)
    state = SearchProviderState()
    deadline = time.monotonic() + SEARCH_TIME_BUDGET
    if hard_deadline is not None:
        deadline = min(deadline, hard_deadline)

    discovered, warnings, seen_warnings = {}, [], set()
    executed, providers_used = [], []
    cache_hits = 0
    covered = set()
    stop_event = threading.Event()

    if DDGS is None:
        _add_warning(warnings, seen_warnings,
                     {"backend": "ddgs", "error": "ddgs package is not installed (pip install ddgs); skipped"})
    if not _active_providers():
        _add_warning(warnings, seen_warnings,
                     {"backend": "all", "error": "No search providers are available"})

    def handle(outcome):
        nonlocal cache_hits
        if outcome.get("skipped"):
            return
        executed.append(outcome["query"])
        for warning in outcome["warnings"]:
            _add_warning(warnings, seen_warnings, warning)
        if outcome.get("cached") and outcome["items"]:
            cache_hits += 1
        if outcome["provider"] and outcome["items"]:
            if outcome["provider"] not in providers_used:
                providers_used.append(outcome["provider"])
            new_items = _absorb(discovered, outcome["items"], outcome["provider"], outcome["query"])
            covered.update(d["store"] for d in new_items)
            if new_items and on_items:
                on_items(new_items)

    def enough():
        product_like = sum(1 for d in discovered.values() if d["product_like"])
        return len(covered) >= ENOUGH_STORES or product_like >= MAX_PAGES_TO_CHECK

    def make_skip(store_name):
        def skip():
            if stop_event.is_set():
                return True
            if stop_check is not None and stop_check():
                return True
            return bool(store_name and store_name in covered)
        return skip

    tasks = [(plan["general"], None), (plan["or_site"], None)]
    tasks += [(plan["per_store"][domain], RETAILERS[domain]) for domain in RETAILERS]

    executor = ThreadPoolExecutor(max_workers=MAX_SEARCH_WORKERS)
    try:
        futures = {executor.submit(_run_query, query, state, deadline, make_skip(store)): query
                   for query, store in tasks}
        try:
            for future in as_completed(futures, timeout=max(0.5, deadline - time.monotonic())):
                try:
                    outcome = future.result()
                except Exception as exc:
                    outcome = {"query": futures[future], "items": [], "provider": None, "cached": False,
                               "skipped": False,
                               "warnings": [{"backend": "internal", "query": futures[future],
                                             "error": short_error(exc)}]}
                handle(outcome)
                if enough() or (stop_check is not None and stop_check()):
                    stop_event.set()
                    break
        except TimeoutError:
            stop_event.set()
            _add_warning(warnings, seen_warnings,
                         {"backend": "all", "error": f"Search time budget ({SEARCH_TIME_BUDGET}s) exhausted"})
    finally:
        stop_event.set()
        executor.shutdown(wait=False, cancel_futures=True)

    def budget_left():
        return hard_deadline is None or hard_deadline - time.monotonic() > 2

    # Fallback 1: broader query, HTML providers allowed
    if not discovered and budget_left():
        fallback_deadline = time.monotonic() + SEARCH_FALLBACK_BUDGET
        if hard_deadline is not None:
            fallback_deadline = min(fallback_deadline, hard_deadline)
        for outcome in _run_queries([plan["fallback"]], state, fallback_deadline, force_html=True):
            handle(outcome)

    # Fallback 2: the retailers' own search pages
    if not discovered and ENABLE_RETAILER_SITE_SEARCH and budget_left():
        query = plan["core"]
        site_executor = ThreadPoolExecutor(max_workers=min(MAX_SEARCH_WORKERS, len(RETAILERS)))
        try:
            site_futures = {site_executor.submit(_retailer_site_search, d, query): d for d in RETAILERS}
            try:
                for future in as_completed(site_futures, timeout=SITE_SEARCH_TIME_BUDGET):
                    try:
                        items, site_warnings = future.result()
                    except Exception as exc:
                        items, site_warnings = [], [{"backend": "retailer_site_search",
                                                     "error": short_error(exc)}]
                    for warning in site_warnings:
                        _add_warning(warnings, seen_warnings, warning)
                    if items:
                        if "retailer_site_search" not in providers_used:
                            providers_used.append("retailer_site_search")
                        new_items = _absorb(discovered, items, "retailer_site_search", query)
                        if new_items and on_items:
                            on_items(new_items)
            except TimeoutError:
                _add_warning(warnings, seen_warnings,
                             {"backend": "retailer_site_search", "error": "Timed out"})
        finally:
            site_executor.shutdown(wait=False, cancel_futures=True)

    products = sorted(discovered.values(), key=lambda d: d["order"])
    return {
        "products": products,
        "search_queries": executed,
        "search_warnings": warnings,
        "providers_used": providers_used,
        "cache_hits": cache_hits,
    }


def select_urls_to_check(discovered_items):
    """
    Round-robin across retailers, product-looking URLs first, user URL first.
    (Kept for compatibility; search_deals now selects URLs incrementally via _PagePipeline.)
    """
    items = sorted(
        discovered_items,
        key=lambda d: (0 if d.get("user_provided") else 1, 0 if d.get("product_like") else 1, d.get("order", 0)),
    )
    chosen = [d for d in items if d.get("user_provided")]
    buckets = defaultdict(list)
    for item in items:
        if not item.get("user_provided"):
            buckets[item["store"]].append(item)

    for round_index in range(MAX_PAGES_PER_STORE):
        for store in list(buckets):
            if len(chosen) >= MAX_PAGES_TO_CHECK:
                return chosen
            if round_index < len(buckets[store]):
                chosen.append(buckets[store][round_index])
    return chosen[:MAX_PAGES_TO_CHECK]


# =========================================================
# PIPELINED PAGE CHECKS
# =========================================================

class _PagePipeline:
    """
    Filters discovered URLs and starts checking them immediately, while the search is still
    running.  Rules applied before any page is fetched:
      * category / search / editorial pages are dropped
      * results whose title/URL do not contain the requested model are dropped
      * colour variants of an already-queued listing are dropped (unless a colour was requested)
      * per-retailer and global page limits; no more pages for a retailer that already blocked
        us or already produced a verified listing
    """

    def __init__(self, product, executor, requested_colours):
        self.product = product
        self.executor = executor
        self.requested_colours = requested_colours
        self.lock = threading.Lock()
        self.futures = {}              # future -> item (touched by the calling thread only)
        self.per_store = defaultdict(int)
        self.total = 0
        self.families = set()
        self.seen_urls = set()
        self.blocked = set()           # retailers that served an anti-bot response this run
        self.verified_stores = set()
        self.deferred = []             # unknown-shaped URLs, used only if a retailer has nothing else
        self.relaxed = []              # product-shaped but "looks unrelated": last resort only
        self.filtered = {}             # url -> {"url", "store", "reason"}

    # ---- read by the search phase ----
    def resolved_enough(self):
        with self.lock:
            return len(self.verified_stores | self.blocked) >= ENOUGH_STORES

    # ---- selection ----
    def _drop(self, item, reason):
        self.filtered[item["url"]] = {"url": item["url"], "store": item.get("store"), "reason": reason}

    def _sort_key(self, item):
        text = f"{item.get('title', '')} {_url_text(item['url'])}"
        colour_pref = 0 if (self.requested_colours and set(detect_colours(text)) & set(self.requested_colours)) else 1
        return (colour_pref, 0 if item.get("product_like") else 1, item.get("order", 0))

    def offer(self, items):
        for item in sorted(items, key=self._sort_key):
            if item["url"] in self.seen_urls:
                continue
            self.seen_urls.add(item["url"])
            kind = classify_url(item["url"])
            item["url_kind"] = kind
            if kind == "non_product":
                self._drop(item, "category / search / non-product page")
                continue
            ok, reason, relaxable = prefilter_candidate(self.product, item)
            if not ok:
                if relaxable and kind == "product":
                    self.relaxed.append(item)
                self._drop(item, reason)
                continue
            if kind != "product":
                self.deferred.append(item)
                continue
            self._queue(item)

    def _queue(self, item):
        store = item["store"]
        with self.lock:
            if store in self.blocked:
                reason = f"{store} already blocked this run"
            elif store in self.verified_stores:
                reason = f"{store} already has a verified listing"
            elif self.per_store[store] >= MAX_PAGES_PER_STORE:
                reason = f"per-retailer page limit ({MAX_PAGES_PER_STORE}) reached"
            elif self.total >= MAX_PAGES_TO_CHECK:
                reason = f"page limit ({MAX_PAGES_TO_CHECK}) reached"
            else:
                reason = None
        if reason:
            self._drop(item, reason)
            return False

        family = family_key(item, self.requested_colours)
        if family in self.families:
            self._drop(item, "colour/seller variant of a listing already queued at this retailer")
            return False
        self.families.add(family)
        self._submit(item)
        return True

    def _submit(self, item):
        with self.lock:
            self.per_store[item["store"]] += 1
            self.total += 1
        self.filtered.pop(item["url"], None)
        self.futures[self.executor.submit(self._check, item)] = item

    def submit_user(self, entry):
        entry["user_provided"] = True
        self.seen_urls.add(entry["url"])
        self._submit(entry)

    def _check(self, item):
        store = item["store"]
        if not item.get("user_provided"):
            with self.lock:
                if store in self.blocked:
                    return {"error": f"Skipped: {store} already served an anti-bot/blocked response "
                                     "in this run (not retried, not bypassed)",
                            "code": "skipped_blocked"}
        data = extract_product_data(item["url"], self.product)
        with self.lock:
            if data.get("code") == "blocked":
                self.blocked.add(store)
            elif "error" not in data:
                self.verified_stores.add(store)
        return data

    def finish_search(self):
        """Last-resort selection once discovery has ended."""
        for item in self.deferred:
            if self.per_store[item["store"]] == 0:
                self._queue(item)
            else:
                self._drop(item, "not a recognisable product-page URL")
        self.deferred = []

        if self.total == 0:
            for item in self.relaxed[:MAX_PAGES_PER_STORE]:
                item["relaxed"] = True
                self._queue(item)
        self.relaxed = []

    def filtered_list(self):
        return list(self.filtered.values())


# =========================================================
# DEAL SEARCH AND VALIDATION
# =========================================================

def _cache_note(page_data):
    return {"from_cache": bool(page_data.get("from_cache")),
            "cache_age_seconds": page_data.get("cache_age_seconds")}


def search_deals(product_info, found_price, budget, product_url=None):
    started = time.monotonic()
    hard_deadline = started + TOTAL_TIME_BUDGET
    product = product_info["product_name"]
    found_price, budget = float(found_price), float(budget)
    requested_colours = detect_colours(product)

    prefetch_robots()   # robots.txt for all retailers loads while the search runs

    page_executor = ThreadPoolExecutor(max_workers=MAX_WORKERS)
    pipeline = _PagePipeline(product, page_executor, requested_colours)

    verified_listings, deals, rejected = [], [], []
    checked_urls = []
    checked_pages = 0
    pages_from_cache = 0
    direct_entry = None

    def add_rejected(item, reason, code):
        category = "could_not_check" if code in UNCHECKED_CODES else "not_a_match"
        rejected.append({"url": item["url"], "store": item["store"], "reason": reason,
                         "code": code, "category": category})

    try:
        # A user-provided product URL is checked even if search engines fail (and starts at once).
        if product_url:
            direct_url = clean_url(product_url)
            if direct_url and is_allowed_retailer(direct_url):
                direct_entry = {
                    "title": "User-provided product URL",
                    "url": direct_url,
                    "snippet": "",
                    "store": retailer_for_url(direct_url),
                    "product_like": is_product_like_url(direct_url),
                    "discovered_via": "user",
                    "query": None,
                    "order": -1,
                }
                pipeline.submit_user(direct_entry)

        search_started = time.monotonic()
        search_info = search_products(
            product, product_info,
            on_items=pipeline.offer,
            stop_check=pipeline.resolved_enough,
            hard_deadline=hard_deadline,
        )
        pipeline.finish_search()
        search_seconds = time.monotonic() - search_started

        discovered = {item["url"]: item for item in search_info["products"]}
        if direct_entry is not None:
            discovered.setdefault(direct_entry["url"], direct_entry)

        page_wait_started = time.monotonic()
        wait = max(1.0, min(PAGE_TIME_BUDGET, hard_deadline - time.monotonic()))
        try:
            for future in as_completed(list(pipeline.futures), timeout=wait):
                item = pipeline.futures[future]

                try:
                    page_data = future.result()
                except Exception as exc:
                    add_rejected(item, f"Unexpected error: {short_error(exc)}", "extraction_failed")
                    continue

                code = page_data.get("code")
                if code != "skipped_blocked":
                    checked_pages += 1
                    checked_urls.append(item["url"])
                if page_data.get("from_cache"):
                    pages_from_cache += 1

                if "error" in page_data:
                    add_rejected(item, page_data["error"], code or "error")
                    continue

                title = page_data.get("name")
                matches, why = title_match_reason(product, title, page_data["url"])
                if not matches:
                    add_rejected(item, f"Title/model mismatch: '{str(title)[:90]}' ({why})", "title_mismatch")
                    continue

                variant = detect_variant(title, page_data["url"])
                if requested_colours and variant and not (set(variant.lower().split()) & set(requested_colours)):
                    add_rejected(item, f"Different colour variant: '{variant}' (requested: "
                                       f"{' '.join(c.title() for c in requested_colours)})", "variant_mismatch")
                    continue

                price = page_data["price"]
                if price < found_price * PRICE_SANITY_RATIO:
                    add_rejected(item, f"Price INR {price:g} is implausibly low versus INR {found_price:g}; "
                                       "not treated as verified", "price_suspicious")
                    continue

                listing = {
                    "name": title,
                    "price": price,
                    "currency": "INR",
                    "url": page_data["url"],
                    "store": page_data["store"],
                    "seller": page_data.get("seller"),
                    "variant": variant,
                    "availability": page_data["availability"],
                    "availability_confirmed": page_data.get("available") is True,
                    "price_source": page_data["source"],
                    "checked_at": page_data["checked_at"],
                    "savings_vs_found_price": round(found_price - price, 2),
                }
                listing.update(_cache_note(page_data))

                if price < found_price and price <= budget:
                    listing["verdict"] = "cheaper_and_within_budget"
                    deals.append(listing)
                elif price >= found_price:
                    listing["verdict"] = "not_cheaper_than_found_price"
                else:
                    listing["verdict"] = "cheaper_but_over_budget"
                verified_listings.append(listing)

        except TimeoutError:
            for future, item in pipeline.futures.items():
                if not future.done():
                    add_rejected(item, f"Timed out (page checks capped at {TOTAL_TIME_BUDGET}s total)",
                                 "timeout")
        page_wait_seconds = time.monotonic() - page_wait_started
    finally:
        page_executor.shutdown(wait=False, cancel_futures=True)
        _CACHE.flush()

    # Deduplicate by canonical URL and sort cheapest first.
    unique = {deal["url"]: deal for deal in deals}
    sorted_deals = sorted(unique.values(), key=lambda item: item["price"])
    verified_listings = list({listing["url"]: listing for listing in verified_listings}.values())
    verified_listings.sort(key=lambda item: item["price"])

    more_expensive = [l for l in verified_listings if l["verdict"] == "not_cheaper_than_found_price"]
    cheaper_over_budget = [l for l in verified_listings if l["verdict"] == "cheaper_but_over_budget"]
    could_not_check = [r for r in rejected if r["category"] == "could_not_check"]
    not_matching = [r for r in rejected if r["category"] == "not_a_match"]
    filtered_urls = pipeline.filtered_list()

    discovered_count = len(discovered)
    if sorted_deals:
        status = "verified_deals"
        message = "Verified deals found."
    elif verified_listings:
        status = "no_cheaper_verified_listings"
        lowest = verified_listings[0]
        message = (
            f"Verified {len(verified_listings)} matching listing(s), but none is cheaper than "
            f"INR {found_price:g} and within the INR {budget:g} budget. Lowest verified price: "
            f"INR {lowest['price']:g} at {lowest['store']}. This covers only the pages checked; "
            "it does not prove that no deal exists elsewhere."
        )
    elif discovered_count == 0:
        status = "no_listings_discovered"
        message = (
            "No retailer pages could be discovered (search providers returned nothing, were blocked, "
            "or failed - see search_warnings). Nothing could be verified, which does NOT mean "
            "that no deals exist."
        )
    else:
        status = "no_verifiable_listings"
        message = (
            f"Discovered {discovered_count} page(s) ({len(filtered_urls)} filtered out before checking) "
            "but none could be verified as a matching, in-stock INR listing (blocked, robots.txt, "
            "missing price data or title mismatch - see could_not_check / rejected_details). "
            "This does NOT mean that no deals exist."
        )

    return {
        "deals": sorted_deals[:5],
        "search_queries": search_info["search_queries"],
        "search_warnings": search_info["search_warnings"],
        "discovered_pages": discovered_count,
        "checked_pages": checked_pages,
        "rejected_pages": len(rejected),
        "verified_at": datetime.now(timezone.utc).isoformat(),
        "message": message,
        # Additional diagnostics (the keys above keep their original meaning)
        "status": status,
        "providers_used": search_info["providers_used"],
        "discovered_urls": [
            {"url": d["url"], "store": d["store"], "product_like": d["product_like"],
             "via": d["discovered_via"], "url_kind": d.get("url_kind")}
            for d in sorted(discovered.values(), key=lambda d: d["order"])
        ],
        "checked_urls": checked_urls,
        "rejected_details": rejected,
        "verified_listings": verified_listings,
        "elapsed_seconds": round(time.monotonic() - started, 2),
        # New in this version
        "result_groups": {
            "verified_cheaper_deals": sorted_deals,
            "verified_more_expensive": more_expensive,
            "verified_cheaper_but_over_budget": cheaper_over_budget,
            "could_not_check": could_not_check,
            "not_matching_pages": not_matching,
            "no_results_found": not verified_listings and not could_not_check,
        },
        "filtered_urls": filtered_urls,
        "cache": {
            "search_queries_from_cache": search_info.get("cache_hits", 0),
            "pages_from_cache": pages_from_cache,
            "enabled": CACHE_ENABLED,
        },
        "timing": {
            "search_seconds": round(search_seconds, 2),
            "page_wait_seconds": round(page_wait_seconds, 2),
        },
    }


# =========================================================
# MAIN ENTRY POINT
# =========================================================

def find_deals(product, found_price, budget, product_url=None):
    if not isinstance(product, str) or not product.strip():
        raise ValueError("Product name must be a non-empty string.")

    try:
        found_price = float(found_price)
        budget = float(budget)
    except (TypeError, ValueError):
        raise ValueError("Found price and budget must be numeric.")

    if found_price <= 0 or budget <= 0:
        raise ValueError("Found price and budget must be positive.")

    if product_url:
        product_url = clean_url(product_url)
        if not product_url:
            raise ValueError("Product URL is invalid.")

    product_info = understand_product(
        product,
        found_price,
        budget,
        product_url,
    )

    results = search_deals(
        product_info,
        found_price,
        budget,
        product_url,
    )

    return {
        "product_analysis": product_info,
        "original_price": found_price,
        "budget": budget,
        "deal_results": results,
    }


# =========================================================
# LOCAL TEST
# =========================================================

def _fmt_listing(item):
    variant = f" | variant: {item['variant']}" if item.get("variant") else ""
    seller = f" | seller: {item['seller']}" if item.get("seller") else ""
    cached = f" | cached ({item.get('cache_age_seconds')}s old)" if item.get("from_cache") else ""
    return (f"INR {item['price']:g} at {item['store']} "
            f"(vs found price: {item['savings_vs_found_price']:+g} saved; "
            f"{item['availability']}; source: {item['price_source']}{variant}{seller}{cached})\n"
            f"      {item['url']}")


def print_report(result):
    analysis = result["product_analysis"]
    deal = result["deal_results"]
    groups = deal["result_groups"]

    print("=" * 72)
    print(f"Product : {analysis['product_name']}")
    print(f"Brand   : {analysis['brand']}   Model: {analysis['model']}   "
          f"Requested colour: {analysis['variant'] or 'any'}")
    print(f"Found price INR {result['original_price']:g} | Budget INR {result['budget']:g}")
    print(f"Status  : {deal['status']}  ({deal['elapsed_seconds']}s total; "
          f"search {deal['timing']['search_seconds']}s, page wait {deal['timing']['page_wait_seconds']}s)")
    print(f"Message : {deal['message']}")
    print("=" * 72)

    print(f"\n[1] VERIFIED CHEAPER DEALS ({len(groups['verified_cheaper_deals'])})")
    for item in groups["verified_cheaper_deals"]:
        print(f"  * {_fmt_listing(item)}")
    if not groups["verified_cheaper_deals"]:
        print("  (none)")

    others = groups["verified_more_expensive"] + groups["verified_cheaper_but_over_budget"]
    print(f"\n[2] VERIFIED LISTINGS THAT ARE NOT DEALS ({len(others)})")
    for item in groups["verified_more_expensive"]:
        print(f"  = MORE EXPENSIVE / SAME: {_fmt_listing(item)}")
    for item in groups["verified_cheaper_but_over_budget"]:
        print(f"  = CHEAPER BUT OVER BUDGET: {_fmt_listing(item)}")
    if not others:
        print("  (none)")

    print(f"\n[3] PAGES THAT COULD NOT BE CHECKED ({len(groups['could_not_check'])})")
    for item in groups["could_not_check"]:
        print(f"  ! [{item['store']}] {item['reason']}\n      {item['url']}")
    if not groups["could_not_check"]:
        print("  (none)")

    if groups["no_results_found"]:
        print("\n[4] NO RESULTS FOUND")
        print("  No matching listing could be verified and no page failed to load. "
              "This does not prove that no deal exists.")

    print("\n" + "-" * 72)
    print("Diagnostics")
    print(f"  Search queries executed ({len(deal['search_queries'])}):")
    for query in deal["search_queries"]:
        print(f"    - {query}")
    print(f"  Providers that returned URLs: {deal['providers_used'] or 'none'}")
    print(f"  Search warnings ({len(deal['search_warnings'])}):")
    for warning in deal["search_warnings"]:
        print(f"    ! [{warning.get('backend')}] {warning.get('error')}")
    print(f"  Discovered {deal['discovered_pages']} | filtered before checking "
          f"{len(deal['filtered_urls'])} | checked {deal['checked_pages']} | "
          f"cache: {deal['cache']['search_queries_from_cache']} search / "
          f"{deal['cache']['pages_from_cache']} page hits")
    for item in deal["filtered_urls"]:
        print(f"    ~ [{item['store']}] {item['reason']}: {item['url']}")
    print(f"  Checked but not a match ({len(groups['not_matching_pages'])}):")
    for item in groups["not_matching_pages"]:
        print(f"    x [{item['store']}] {item['reason']}\n        {item['url']}")
    print("=" * 72)


if __name__ == "__main__":
    test_cases = [
        ("Sony WH-CH720N headphones", 7990, 6500),
        ("boAt Rockerz 450", 1499, 1000),
        ("Samsung Galaxy Buds FE", 6999, 5000),
        ("Logitech G102 gaming mouse", 1299, 900),
        ("HP Victus 15 laptop", 65990, 60000),
        ("Samsung Galaxy M35 5G 8GB/128GB", 18999, 16000),
        ("JBL Tune 510BT", 2499, 2000),
        ("Kingston DataTraveler 64GB USB drive", 499, 300),
        ("Apple AirPods 4", 12900, 10000),
        ("Dell MS116 wired mouse", 299, 500)
    ]

    for product, found_price, budget in test_cases:
        print(f"\nTesting: {product}")
        result = find_deals(
            product=product,
            found_price=found_price,
            budget=budget
        )
        print(result)