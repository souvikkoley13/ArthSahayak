"""Thin adapter around the existing non-AI deal finder."""
from urllib.parse import urlsplit

import model2


def find_deals(product: str, found_price: float, budget: float, product_url: str | None = None) -> dict:
    return model2.find_deals(product, found_price, budget, product_url)


def suggested_websites(could_not_check: list[dict]) -> list[dict]:
    reasons = {
        "blocked": "We couldn't automatically access this listing. You can check it manually.",
        "no_price": "We found this product page but couldn't verify its current price. Check it manually.",
    }
    suggestions = []
    seen_urls = set()

    for item in could_not_check:
        reason = reasons.get(item.get("code"))
        url = item.get("url")
        store = item.get("store")
        if not reason or not isinstance(url, str) or not isinstance(store, str) or not store.strip():
            continue

        try:
            if any(character.isspace() for character in url):
                continue
            parsed_url = urlsplit(url)
            parsed_url.port
        except ValueError:
            continue

        if (
            parsed_url.scheme not in {"http", "https"}
            or not parsed_url.hostname
            or parsed_url.username is not None
            or parsed_url.password is not None
            or model2.clean_url(url) is None
            or not model2.is_allowed_retailer(url)
            or model2.classify_url(url) != "product"
        ):
            continue

        canonical_url = model2.clean_url(url)
        if canonical_url in seen_urls:
            continue
        seen_urls.add(canonical_url)
        suggestions.append({"store": store, "url": url, "reason": reason})

    return suggestions
