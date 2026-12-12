"""Explainable red-flag detector used by the frontend-facing `/analyze` route.

The saved classifier gives one number for the whole message. The UI also needs the
*exact words* that look wrong, so this module finds them with plain regular
expressions. Every flag type is one of the 11 names the frontend already knows
(`frontend/components/FlagList.tsx`), and every rule carries an English and a
Hinglish reason. These are pattern checks, not proof.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

CUR = r"(?:₹|rs\.?\s?|inr\s?)"  # rupee sign / Rs / INR before an amount
_SENT = r"[^.!?\n]"  # "stay inside one sentence" filler
SHORTENERS = ("bit.ly", "tinyurl.com", "t.co", "goo.gl", "cutt.ly", "is.gd", "rb.gy", "shorturl.at", "ow.ly", "tiny.cc")


@dataclass(frozen=True)
class Rule:
    type: str
    weight: int  # noisy-OR weight, 0-100
    patterns: tuple[re.Pattern[str], ...]
    negatable: bool  # "no registration fee" must not count as a flag
    en: str
    hi: str


def _p(*sources: str) -> tuple[re.Pattern[str], ...]:
    return tuple(re.compile(s, re.IGNORECASE) for s in sources)


RULES: tuple[Rule, ...] = (
    Rule(
        "upfront_fee", 65, _p(
            r"\b(?:registration|joining|security|training|processing|activation|verification|refundable|kit)"
            r"\s+(?:fee|fees|deposit|charges?|amount)\b",
            # amount ... fee word, but never across a second amount (OCR often drops full stops)
            rf"{CUR}[\d,]+(?:(?!{CUR}){_SENT}){{0,45}}\b(?:fee|fees|deposit|charges?)\b",
            rf"\b(?:pay|deposit)\b(?!\s+(?:you|u)\b){_SENT}{{0,60}}{CUR}[\d,]+(?:(?:(?!{CUR}){_SENT}){{0,45}}\b(?:fee|fees|deposit|charges?)\b)?",
        ), True,
        "Real employers don't charge you to start. Asking for money up front is the most common job-scam signal.",
        "Asli company kaam dene ke liye paise nahi maangti. Pehle paise maangna job scam ka sabse bada nishaan hai.",
    ),
    Rule(
        "unrealistic_pay", 40, _p(
            rf"{CUR}\d[\d,]{{3,}}(?:\s*[–-]\s*{CUR}?\d[\d,]{{3,}})?\s*(?:(?:/|per\s+|a\s+|every\s+)\s*)?"
            r"(?:day|daily|hour|hr|week|task|video|like|order)\b",
            r"\b(?:guaranteed|assured)\s+(?:income|returns?|profit|salary|earnings?)\b",
            r"\bdouble\s+your\s+money\b",
            r"\bearn\s+(?:lakhs?|thousands?)\b",
            r"\byou(?:'ve| have)\s+won\b|\bclaim\s+your\s+(?:reward|prize)\b|\bfree\s+gift\b|\bgiveaway\b",
        ), False,
        "The pay or reward is far higher than the work could justify. If it sounds too good to be true, it usually is.",
        "Kaam ke hisaab se paisa bahut zyada hai. Jo baat sach hone ke liye bahut achhi lage, aksar sach nahi hoti.",
    ),
    Rule(
        "off_platform_contact", 30, _p(
            rf"\b(?:dm|message|msg|contact|text|ping|reach|join|add)\b{_SENT}{{0,20}}\b(?:telegram|whatsapp|signal)\b",
            r"\b(?:telegram|whatsapp)\s+(?:group|channel|number|id)\b",
            r"\b(?:t|wa)\.me/\S+",
            r"\bwhatsapp\b\s*(?:no\.?\s*)?\+?[\d-]{8,}",
            r"(?<![\w.])@[a-z]\w{3,}",
        ), False,
        "It pulls you onto Telegram or WhatsApp. Scammers move chats off official platforms so there is no record or report button.",
        "Baat Telegram ya WhatsApp par le jaayi ja rahi hai. Scammer official platform se hatate hain taaki koi record ya report option na rahe.",
    ),
    Rule(
        "urgency", 15, _p(
            r"\bonly\s+\d+\s+(?:seats?|slots?|spots?|vacanc\w+|positions?)\s+(?:left|remaining)\b",
            r"\blimited\s+(?:seats?|slots?|time|vacanc\w+)\b",
            r"\b(?:hurry(?:\s+up)?|last\s+chance|act\s+now|immediately|urgent(?:ly)?|today\s+only|final\s+warning)\b",
            r"\bexpires?\s+(?:today|soon|tonight)\b",
            r"\bbefore\s+(?:midnight|the\s+batch\s+closes|it'?s\s+too\s+late)\b|\bbatch\s+closes\b",
            r"\b(?:do\s+not|don'?t)\s+miss\b|\bto\s+lock\s+your\s+slot\b",
            r"\bwithin\s+\d+\s+(?:minutes?|mins?|hours?|hrs?)\b",
            rf"\baccount\b{_SENT}{{0,20}}\b(?:blocked|suspended|closed|frozen)\b",
        ), False,
        "It rushes you. Pressure to decide now is meant to stop you from checking.",
        "Jaldi karne ka dabaav hai. Abhi decide karne ka pressure isliye hota hai taaki aap check na kar sako.",
    ),
    Rule(
        "upi_collect", 70, _p(
            r"\b(?:collect\s+request|enter\s+(?:your\s+)?upi\s+pin|upi\s+pin|approve\s+the\s+request|scan\s+(?:this|the)\s+qr(?:\s+code)?)\b",
        ), True,
        "A UPI collect request or PIN prompt takes money out of your account. You never need a PIN to receive money.",
        "UPI collect request ya PIN maangna aapke account se paise nikalta hai. Paise lene ke liye kabhi PIN nahi lagta.",
    ),
    Rule(
        "short_link", 20, _p(
            r"\b(?:" + "|".join(re.escape(h) for h in SHORTENERS) + r")/[^\s<>\"')]*",
        ), False,
        "A shortened link hides where it really goes. Don't open it before checking the sender.",
        "Chhota link asli jagah chhupa deta hai. Bhejne wale ko check kiye bina na kholo.",
    ),
    Rule(
        "no_interview", 25, _p(
            r"\b(?:no\s+interview|without\s+(?:an\s+)?interview|direct\s+(?:joining|selection)|"
            r"instant\s+(?:joining|selection|hiring|offer)|selected\s+without|zero\s+interview|"
            r"no\s+resume|bina\s+(?:kisi\s+)?(?:interview|experience)|interview\s+nahi)\b",
        ), False,
        "No interview and instant selection. Genuine employers screen candidates first.",
        "Bina interview ke seedha selection. Asli employer pehle candidate ko check karte hain.",
    ),
    Rule(
        "task_scam", 50, _p(
            rf"\b(?:like|subscribe(?:\s+to)?|follow|rate|review|share|watch)\b{_SENT}{{0,25}}"
            rf"\b(?:youtube|videos?|channels?|reels?|posts?|products?|apps?)\b{_SENT}{{0,15}}\b(?:and|&|to)\s+(?:earn|get\s+paid)\b",
            rf"\bearn\b{_SENT}{{0,30}}\bby\s+(?:liking|watching|rating|reviewing|sharing|subscribing|following)\b",
            r"\b(?:order[- ]boosting|prepaid\s+merchant|merchant\s+(?:rating\s+)?tasks?|captcha\s+entry|app[- ]download)\b",
            r"\blevel[- ]?\d\s+payouts?\b|\bunlock\s+(?:your\s+)?first\b",
        ), False,
        "Paying you to like, rate or watch is the classic paid-task scam. Real brands don't pay for likes.",
        "Like, rate ya video dekhne ke paise milna classic paid-task scam hai. Asli brands likes ke paise nahi dete.",
    ),
    Rule(
        "impersonation", 20, _p(
            r"\b(?:rbi|sebi|cbi|income[- ]tax|customs|police|trai|npci)\s+(?:officer|official|department|dept|executive|agent)\b",
            r"\b(?:bank|kyc)\s+(?:officer|executive)\b|\bour\s+officer\b",
            r"\b(?:scholarship\s+cell|student\s+ambassador|onboarding\s+desk)\b",
        ), False,
        "It claims to be an official body. Banks and government offices don't ask for details over chat.",
        "Yeh khud ko official sansthan bata raha hai. Bank aur sarkari daftar chat par details nahi maangte.",
    ),
    Rule(
        "personal_data", 55, _p(
            r"\b(?:send|share|provide|enter|submit|reply\s+with|tell\s+us|confirm)\s+(?:me\s+)?(?:your\s+)?"
            r"(?:otp|one[- ]time\s+password|password|pin|cvv|card\s+details|bank\s+details)\b",
            r"\b(?:otp|one[- ]time\s+password|password|pin|cvv|card\s+details|bank\s+details)\b.{0,25}\b(?:to\s+verify|to\s+confirm|for\s+verification)\b",
            rf"\b(?:send(?:ing)?|share|upload(?:ing)?|submit|provide|attach|reply\s+with)\b{_SENT}{{0,60}}"
            r"\b(?:aadhaar|aadhar|pan\s+(?:card|copy)|passport|selfie|passbook|bank\s+(?:account|details)|"
            r"card\s+number|debit\s+card\s+details|cvv|otp|upi\s+pin)\b",
        ), True,
        "It asks for an OTP, PIN, password or ID. No genuine employer or bank needs these over chat.",
        "Yeh OTP, PIN, password ya ID maang raha hai. Koi asli employer ya bank chat par yeh nahi maangta.",
    ),
)

# English / Hinglish titles for the explanation text (the UI has its own for the cards).
TITLES: dict[str, tuple[str, str]] = {
    "upfront_fee": ("an upfront fee", "pehle paise maangna"),
    "unrealistic_pay": ("unrealistic pay or a prize", "bahut zyada pay ya inaam"),
    "off_platform_contact": ("a move to Telegram/WhatsApp", "Telegram/WhatsApp par bulana"),
    "urgency": ("pressure to hurry", "jaldi karne ka dabaav"),
    "upi_collect": ("a UPI collect/PIN request", "UPI collect/PIN request"),
    "short_link": ("a shortened link", "chhota link"),
    "suspicious_link": ("a suspicious link", "shak waala link"),
    "no_interview": ("no interview", "bina interview selection"),
    "task_scam": ("a paid-task offer", "paid-task offer"),
    "impersonation": ("an official-body claim", "official hone ka dava"),
    "personal_data": ("a request for OTP/ID/bank details", "OTP/ID/bank details ki maang"),
}
WEIGHTS: dict[str, int] = {r.type: r.weight for r in RULES} | {"suspicious_link": 40}
_RULE_BY_TYPE = {r.type: r for r in RULES}

_NEG_WORD = re.compile(r"\b(?:no|not|never|without|zero|don'?t|nahi|nahin|mat)\b", re.IGNORECASE)
_NEG_AFTER = re.compile(r"^\s*(?:mat|nahi|nahin|na)\b", re.IGNORECASE)
_SENTENCE_END = re.compile(r"[.!?\n]")
# "I can pay", "we will pay": somebody offering to pay *you* is not a fee demand.
_PAYER_BEFORE = re.compile(r"\b(?:i|we|they|will|can|would|shall|'ll)\s*$", re.IGNORECASE)


@dataclass(frozen=True)
class Span:
    start: int
    end: int
    type: str


def _is_negated(text: str, start: int, end: int) -> bool:
    """True when a negation sits earlier in the same sentence, inside the match, or Hinglish-style right after it."""
    before = _SENTENCE_END.split(text[max(0, start - 80):start])[-1]
    return bool(_NEG_WORD.search(before)) or bool(_NEG_WORD.search(text[start:end])) or bool(_NEG_AFTER.match(text[end:end + 30]))


def reason_for(type_: str, lang: str) -> str:
    rule = _RULE_BY_TYPE.get(type_)
    if rule is None:  # suspicious_link reasons are built per link
        return ""
    return rule.hi if lang == "hinglish" else rule.en


def find_spans(text: str) -> list[Span]:
    """Every rule hit in `text`, sorted by position and never overlapping.

    When two hits overlap the heavier rule wins, then the longer match.
    """
    candidates: list[Span] = []
    for rule in RULES:
        for pattern in rule.patterns:
            for m in pattern.finditer(text):
                start, end = m.start(), m.end()
                while end > start and text[end - 1] in ".,;:!?)\"'":
                    end -= 1  # never highlight trailing punctuation
                if end <= start:
                    continue
                if rule.negatable and _is_negated(text, start, end):
                    continue
                if rule.type == "upfront_fee" and _PAYER_BEFORE.search(text[max(0, start - 14):start]):
                    continue
                candidates.append(Span(start, end, rule.type))
    return resolve_overlaps(candidates)


def resolve_overlaps(spans: list[Span]) -> list[Span]:
    chosen: list[Span] = []
    for s in sorted(spans, key=lambda s: (-WEIGHTS.get(s.type, 0), -(s.end - s.start), s.start)):
        if all(s.end <= c.start or s.start >= c.end for c in chosen):
            chosen.append(s)
    return sorted(chosen, key=lambda s: (s.start, s.end))


def rules_score(types: set[str]) -> float:
    """Noisy-OR over the distinct flag types found: 100 * (1 - prod(1 - w/100))."""
    miss = 1.0
    for t in types:
        miss *= 1 - WEIGHTS.get(t, 0) / 100
    return round(100 * (1 - miss), 1)
