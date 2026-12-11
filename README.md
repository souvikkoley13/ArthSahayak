# ArthSahayak

Check a job offer, DM or screenshot **before** the money leaves your UPI. Scores the scam risk 0 to 100,
highlights every red flag with a reason (English or Hinglish), and suggests real gigs instead.
A second tool, **Before you buy**, finds cheaper picks and shows what a purchase costs in canteen lunches.

Built for RackItUp 2026, Theme 02 Student Life & Learning. Team: Merge Conflict Squad.

- **Live app:** <PASTE VERCEL URL>
- **API health:** <PASTE RENDER URL>/health
- **Demo video:** <PASTE LINK>

## How it works

One message in, three independent checks, one explainable score out.

1. **Vision LLM** reads the text or screenshot and returns strict JSON: a risk number and the exact phrases that look wrong.
2. **Rule engine** (`backend/app/rules.py`) checks 11 red-flag types (the same names as our dataset labels): upfront fee, unrealistic pay, Telegram/WhatsApp-only contact, urgency, UPI collect, short and look-alike links, no interview, task scams, impersonation, requests for Aadhaar/PAN/bank details. A negation guard stops "no registration fee" counting as a red flag.
3. **Learned classifier** (`backend/app/classifier.py`): logistic regression on hashed word and trigram features, trained on our labelled dataset, calibrated on a held-out split.
4. **Domain age** (WHOIS) looks up every link; brand-new domains add risk.
5. **Scorer** (`backend/app/scoring.py`) fuses them: `0.7 * LLM + 0.3 * rules`, then 30% classifier, plus the domain bump.

Bands: 0 to 34 safe, 35 to 69 caution, 70 to 100 likely scam.

## Evaluation

Data: 1,000 labelled messages (500 scam, 500 genuine) in English and Hinglish, with flag types and
explanations. The messages are **synthetic** and templated: they form about 51 families of near-identical
messages. `backend/scripts/prepare_dataset.py` removes label-leaking placeholders and splits by **family**
(train 570, dev 188, test 242), so no near-copy of a test message is ever seen during tuning.
`backend/data/hard_cases.jsonl` holds 24 hand-written messages that are not from that file.

`cd backend && python scripts/eval.py --split test` prints the confusion matrix. Score >= 70 counts as "scam".

| Date | Mode | Split | Messages | Caught | Missed | False alarms |
|---|---|---|---|---|---|---|
| 11 Dec | rules + classifier (no LLM) | dev | 188 | 90 of 98 | 8 | 0 of 90 |
| 11 Dec | rules + classifier (no LLM) | test | 242 | 69 of 108 | 39 | 0 of 134 |
| 11 Dec | rules + classifier (no LLM) | hard | 24 | 2 of 12 | 10 | 0 of 12 |
| <date> | full (LLM on) | test | 242 | <x> | <y> | <z> |
| <date> | full (LLM on) | hard | 24 | <x> | <y> | <z> |

What this shows: rules and the classifier never raise a false alarm but miss scams worded in ways they
have not seen (test, and especially hard). That is why the LLM is the main signal and the other two are
the explainable safety net that keeps working when the LLM is down.

## Run it locally

```bash
# backend
cd backend && python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env          # add GEMINI_API_KEY to enable the LLM
uvicorn app.main:app --reload --port 8000

# frontend (second terminal)
cd frontend && cp .env.example .env.local
npm install && npm run dev    # http://localhost:3000
```

## Tests

```bash
cd backend && python scripts/prepare_dataset.py && pytest -q      # 71 tests: rules, dataset, classifier, API, contract, quality gate
cd frontend && npm test && npm run typecheck && npm run build      # contract fixtures + highlighter logic
```

## Known limits

- The 1,000-message dataset is synthetic and templated; real-world wording varies more (see the hard set).
- Rules are regular expressions; WHOIS can fail or be blocked (cached demo domains still work).
- English and Hinglish only.
