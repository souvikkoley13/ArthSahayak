"""Generate transparent, rule-based context for scam classifier results."""
import re


_SIGNAL_PATTERNS = (
    (
        "request for sensitive credentials or verification codes",
        re.compile(
            r"\b(?:send|share|provide|enter|submit|reply with|tell us|confirm)"
            r"\s+(?:me\s+)?(?:your\s+)?(?:otp|one[- ]time password|password|pin|cvv|"
            r"card details|bank details)\b"
            r"|\b(?:otp|one[- ]time password|password|pin|cvv|card details|bank details)"
            r"\b.{0,25}\b(?:to verify|to confirm|for verification)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "urgency or account restriction language",
        re.compile(
            r"\b(?:immediately|urgent(?:ly)?|act now|within \d+ minutes?|within \d+ hours?|"
            r"expires? today|limited time|final warning|account.{0,20}"
            r"(?:blocked|suspended|closed))\b",
            re.IGNORECASE,
        ),
    ),
    (
        "request to transfer money or pay an unexpected fee",
        re.compile(
            r"\b(?:pay|transfer|send|deposit|wire)\b.{0,40}"
            r"\b(?:money|cash|fee|rupees?|account|upi)\b"
            r"|\b(?:money|cash|fee|rupees?|upi)\b.{0,40}"
            r"\b(?:pay|transfer|send|deposit|wire)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "prize, reward, or unusually attractive return claim",
        re.compile(
            r"\b(?:you(?:'ve| have) won|winner|prize|giveaway|free gift|"
            r"guaranteed return|double your money|claim your reward)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "link using a known URL-shortening service",
        re.compile(
            r"\b(?:bit\.ly|tinyurl\.com|t\.co|goo\.gl|cutt\.ly|is\.gd)/",
            re.IGNORECASE,
        ),
    ),
)


def explain_prediction(message: str, prediction: dict) -> dict:
    """Add observable message indicators without claiming model feature attribution."""
    signals = [label for label, pattern in _SIGNAL_PATTERNS if pattern.search(message)]
    label = str(prediction["prediction"]).upper()
    probability = float(prediction["scam_probability"])
    risk = str(prediction["risk"])

    summary = (
        f"The classifier marked this message as {label} "
        f"({probability:.1f}% scam probability; {risk} risk)."
    )
    if signals:
        evidence = "Detected indicators: " + "; ".join(signals) + "."
        if label != "SCAM":
            evidence += " These indicators warrant a careful manual review."
    else:
        evidence = "No common English-language scam indicators were matched."

    caveat = (
        "The classifier uses the message as a whole and does not provide per-word "
        "attribution; these English-language indicators are pattern checks, not proof."
    )
    if label != "SCAM":
        caveat += " A LEGIT result is not a guarantee that a message is safe."

    return {"reasoning": f"{summary} {evidence} {caveat}", "signals": signals}
