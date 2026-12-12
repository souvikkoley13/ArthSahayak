"""Builds the frontend `/analyze` answer from the saved classifier plus red-flag rules.

Pipeline: classifier probability (whole message) + rule hits (exact words) + domain age
-> one explainable 0-100 score. If the classifier cannot run, the answer is built from
rules and domain age alone and marked `mode: "rules_only"`.
"""
from __future__ import annotations

import base64
import binascii
import math

from app.services import catalog, domain_age, red_flags

# --- score fusion -------------------------------------------------------------------
# The saved classifier is useful but over-confident: on held-out genuine messages it often says
# 40-70% scam-like. Two measured, explainable corrections (see scripts/calibrate_fusion.py):
#  1. Platt scaling of its probability, fitted on the train split of our labelled data;
#  2. an uncorroborated classifier verdict (no visible red flag at all) counts only 60%, so
#     "likely a scam" always comes with at least one listed reason.
PLATT_A, PLATT_B = 0.8956, -0.6307
UNCORROBORATED = 0.6
CORROBORATION_MIN_RULES = 15  # a single weak flag (e.g. urgency, weight 15) is enough
SAFE_BELOW = 35
SCAM_FROM = 70

BAND_LABEL = {
    "safe": ("looks safe", "safe lag raha hai"),
    "caution": ("be careful", "savdhaan raho"),
    "scam": ("likely a scam", "scam hone ki sambhavna zyada hai"),
}

_JPEG, _PNG = b"\xff\xd8\xff", b"\x89PNG\r\n\x1a\n"


def band_for(score: int) -> str:
    return "safe" if score < SAFE_BELOW else "caution" if score < SCAM_FROM else "scam"


def calibrate(model_pct: float) -> float:
    """Raw classifier probability (0-100) -> calibrated probability (0-1)."""
    p = min(max(model_pct / 100, 1e-4), 1 - 1e-4)
    return 1 / (1 + math.exp(-(PLATT_A * math.log(p / (1 - p)) + PLATT_B)))


def fuse(model_pct: float | None, rules_pct: float, bump: int) -> int:
    """0-100 score: noisy-OR of the (corroborated) classifier and the rule score, plus a young-domain bump.

    Without a classifier (`model_pct` is None) the rule score stands alone.
    """
    if model_pct is None:
        base = rules_pct
    else:
        p = calibrate(model_pct)
        if rules_pct < CORROBORATION_MIN_RULES:
            p *= UNCORROBORATED
        base = 100 * (1 - (1 - p) * (1 - rules_pct / 100))
    return int(max(0, min(100, round(base + bump))))


# ---------- image input ----------

class ImageError(ValueError):
    """Bad image input. `status` is the HTTP status the route should answer with."""

    def __init__(self, message: str, status: int):
        super().__init__(message)
        self.status = status


def decode_image(image_b64: str, max_bytes: int) -> tuple[bytes, str]:
    """Raw base64 or a data: URL -> (bytes, file suffix). Checks size and the real file signature."""
    payload = image_b64.strip()
    if payload.lower().startswith("data:"):
        payload = payload.partition(",")[2]
    try:
        data = base64.b64decode("".join(payload.split()), validate=True)
    except (binascii.Error, ValueError):
        raise ImageError("We couldn't read that image. Try a different screenshot.", 422) from None
    if not data:
        raise ImageError("The uploaded image is empty.", 422)
    if len(data) > max_bytes:
        raise ImageError("That image is too large. Please use one under 5 MB.", 413)
    if data.startswith(_JPEG):
        return data, ".jpg"
    if data.startswith(_PNG):
        return data, ".png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return data, ".webp"
    raise ImageError("Please upload a JPEG, PNG or WebP image.", 415)


# ---------- offsets ----------

def _utf16_offsets(text: str):
    """The browser slices strings by UTF-16 units, Python by code points; convert so emoji don't shift highlights."""
    if text.isascii() or all(ord(c) <= 0xFFFF for c in text):
        return lambda i: i
    prefix = [0]
    for ch in text:
        prefix.append(prefix[-1] + (2 if ord(ch) > 0xFFFF else 1))
    return lambda i: prefix[i]


# ---------- explanation ----------

def _plural(n: int, word: str) -> str:
    return f"{n} {word}" + ("" if n == 1 else "s")


def build_explanation(score: int, band: str, flag_types: list[str], model_pct: float | None, lang: str) -> str:
    hi = lang == "hinglish"
    label = BAND_LABEL[band][1 if hi else 0]
    titles = [red_flags.TITLES.get(t, (t, t))[1 if hi else 0] for t in dict.fromkeys(flag_types)]
    parts: list[str] = [f"{score}/100: {label}."]
    if titles:
        listed = ", ".join(titles)
        parts.append(f"{len(titles)} khatre ke nishaan mile: {listed}." if hi else f"{_plural(len(titles), 'warning sign')} found: {listed}.")
    else:
        parts.append("Koi khaas khatre ka nishaan nahi mila." if hi else "No specific warning signs were found.")
    if model_pct is not None:
        parts.append(
            f"Hamare model ko yeh {int(model_pct)}% scam jaisa laga." if hi
            else f"Our trained model rated it {int(model_pct)}% scam-like."
        )
    parts.append(
        "Yeh ek automatic andaaza hai, saboot nahi. Paise dene se pehle khud verify karo." if hi and band != "safe"
        else "Kam score ka matlab guarantee nahi hai. Paise dene se pehle verify karo." if hi
        else "This is an automated estimate, not proof. Verify independently before paying anyone." if band != "safe"
        else "A low score is a signal, not a guarantee. Verify before paying anyone."
    )
    return " ".join(parts)


# ---------- main entry ----------

def build_response(text: str, model_pct: float | None, lang: str) -> dict:
    """Everything except running the model: rules, domains, fusion, alternatives. `model_pct` is None in rules-only mode."""
    spans = list(red_flags.find_spans(text))

    links = domain_age.find_links(text)
    ages = domain_age.domain_ages(sorted({l.host for l in links}))
    suspicious: list[tuple[red_flags.Span, str, str]] = []
    for link in links:
        if link.host in red_flags.SHORTENERS:
            continue  # already reported as a short link
        age = ages.get(link.host)
        tld = link.host.rsplit(".", 1)[-1]
        if age is not None and age < 180:
            en = f"This link points to a website registered only {'1 day' if age == 1 else f'{age} days'} ago. Scam sites are usually days or weeks old."
            hi = f"Yeh link sirf {age} din purani website ka hai. Scam sites aksar kuch din ya hafte purani hoti hain."
        elif age is None and tld in domain_age.SUSPICIOUS_TLDS:
            en = f"This link ends in a cheap, throwaway-style domain (.{tld}) and we couldn't check how old it is."
            hi = f"Yeh link sasta, throwaway jaisa domain (.{tld}) hai aur hum uski umar check nahi kar paaye."
        else:
            continue
        suspicious.append((red_flags.Span(link.start, link.end, "suspicious_link"), en, hi))

    suspicious_reason = {(s.start, s.end): (en, hi) for s, en, hi in suspicious}
    final = red_flags.resolve_overlaps(spans + [s for s, _, _ in suspicious])

    to_u16 = _utf16_offsets(text)
    flags = []
    for s in final:
        if s.type == "suspicious_link":
            en, hi = suspicious_reason[(s.start, s.end)]
            reason = hi if lang == "hinglish" else en
        else:
            reason = red_flags.reason_for(s.type, lang)
        flags.append({"start": to_u16(s.start), "end": to_u16(s.end), "type": s.type, "reason": reason, "source": "rule"})

    types = [s.type for s in final]
    rules_pct = red_flags.rules_score(set(types))
    score = fuse(model_pct, rules_pct, domain_age.domain_bump(ages))
    band = band_for(score)
    return {
        "score": score,
        "band": band,
        "text": text,
        "flags": flags,
        "domains": [{"host": h, "age_days": ages[h]} for h in sorted(ages)],
        "explanation": build_explanation(score, band, types, model_pct, lang),
        "alternatives": catalog.safer_gigs(text) if band != "safe" else [],
        "signals": {
            "llm": None,
            "rules": rules_pct,
            "domain": domain_age.domain_signal(ages),
            "model": None if model_pct is None else round(model_pct, 1),
        },
        "mode": "full" if model_pct is not None else "rules_only",
    }
