# ArthSahayak

**Check it before you pay.** Paste a job offer, a DM, an SMS or a screenshot and ArthSahayak scores the scam risk from 0 to 100,
highlights the exact words that look wrong, explains each red flag in English or Hinglish, and points you to something safer.
A second tool, **Before you buy**, finds cheaper picks and shows what a purchase really costs in canteen lunches.

Built for **Rack It Up 2026**, Theme 02: Student Life & Learning. Team **Merge Conflict Squad**:
Souvik Koley (leader), Sahil Vishwasrao, Sarthak Dey, Ankit Anand.

- **Live app:** <PASTE VERCEL URL>
- **API health:** <PASTE RENDER URL>/health
- **Demo video:** <PASTE LINK>

---

## The problem

Students lose money in two ways: scams that promise easy earnings, and impulse buys. The usual defences arrive too late:
caller-ID apps only know numbers someone already reported, bank alerts come after the money is gone, and searching the web
is manual. ArthSahayak checks the offer **before the money leaves your UPI**, and shows *why*, not just "this looks bad".

## Meet Priya

Priya is a second-year student with Rs 1,800 left for 12 days. A Telegram "job" promises Rs 2,500 a day for liking YouTube
videos, after a Rs 499 registration fee.

1. She pastes the message. ArthSahayak scores it **94 / 100, likely a scam**, and marks the fee, the pay, the Telegram-only
   contact and the "only 10 seats" pressure. The site in the link was registered 9 days ago.
2. It shows a real alternative instead: a Rs 1,500 poster-design gig.
3. She then checks Rs 4,000 earbuds in **Before you buy** and gets a Rs 1,399 pick plus a nudge: *25 canteen lunches*.

Total: **Rs 2,601 saved and one scam avoided, in under a minute.** Try it with `/check?demo=priya`.

---

## What you can do

| Page | What it does |
|---|---|
| `/` | Landing page: a living-moss 3D hero that fits any screen, with a floating dock to every tool. |
| `/check` | Paste a message or upload a screenshot. Score dial, highlighted red flags, safer gigs, a shareable result card. |
| `/buy` | **Before you buy**: cheaper picks, student perks, and the price in canteen lunches. |
| `/how` | How the score is built: four signals, the 11 red flags, what each score band means. |

- Reads **screenshots** directly with a vision model (no OCR step).
- Works in **English and Hinglish**, with a toggle for the explanations.
- The result card shares only the score and a link, never the message.
- Accessible by default: skip link, labelled controls, 44 px touch targets, `aria-live` results, reduced-motion support.

---

## How the score works

One message in, four independent signals, one explainable score out.

```
Student phone -> Next.js (Vercel) -> FastAPI (Render)  backend/app/main.py
   |- llm.py         Gemini vision, structured JSON, exact quotes (None on any failure)
   |- rules.py       11 plain red-flag rules, noisy-OR, negation guard
   |- classifier.py  logistic regression on hashed word + trigram features
   `- links.py       WHOIS domain age + a cache of demo domains
 -> scoring.py fuses them -> catalog.py (safer gigs, cheaper picks) | cache.py (LRU + demo cache)
```

| Signal | What it does |
|---|---|
| **AI reading** | The main signal. Reads text or a screenshot and returns a risk number plus the exact phrases that look wrong. The backend finds those phrases itself, so highlights always land on real words. |
| **Rule engine** | 11 red-flag types, the same names as our dataset labels: upfront fee, unrealistic pay, off-platform contact, urgency, UPI collect request, short link, suspicious link, no interview, paid-task scam, impersonation, requests for Aadhaar/PAN/bank details. A negation guard stops "no registration fee" from counting as a flag. |
| **Learned model** | Logistic regression on 2,048 hashed word and character-trigram features, trained on our labelled data and calibrated on a held-out split. |
| **Domain age** | WHOIS look-up for every link. A website made last week adds risk. Well-known domains (Internshala, LinkedIn, gov.in and similar) are never looked up. |

**Fusion:** `0.7 * AI + 0.3 * rules`, then blend 30% of the learned model, then add a bump for brand-new domains
(youngest domain under 30 days: +15, under 180 days: +8), clamped to 0 to 100.

| Score | Meaning |
|---|---|
| 0 to 34 | Looks safe |
| 35 to 69 | Be careful |
| 70 to 100 | Likely a scam |

**If the AI is down** the answer still comes back from rules + the learned model + domain age, and the app says so
(`mode: "rules_only"`). A screenshot with the AI down returns a clear 503 instead of a guess.

### API

- `POST /analyze` takes `{ text? (max 5,000 chars), image_b64? (PNG/JPEG/WebP, max 5 MB), lang: "en" | "hinglish" }` and returns
  `{ score, band, text, flags[{start,end,type,reason,source}], domains[], explanation, alternatives[], signals{llm,rules,domain,model}, mode }`.
  Flag offsets are character positions in the returned `text`, sorted and never overlapping.
- `POST /before-you-buy` takes `{ product, price, budget? }` and returns `{ picks[], perks[], nudge, saving }`.
- `GET /health` returns `{ ok, llm, mock, model, classifier }`.
- Errors are `{ "detail": "human readable" }`. The frontend validates every response with zod (`frontend/lib/api.ts`).

### Switches for judging day

| Switch | Effect |
|---|---|
| blank `GEMINI_API_KEY` | rules + learned model only |
| `USE_MOCK=true` | fixed Priya answer, no network |
| `WHOIS_LIVE=false` | use cached domain ages only |
| delete `backend/data/model/clf.npz` | `signals.model` becomes null |

---

## The design

The landing page is a static 3D scene (three.js, a procedural moss root, liquid-metal buttons) served at `/` through a rewrite.
Every app page shares the same atmosphere: one floating dock with the tree mark, the same moss roots, drifting vapor that
parts around your cursor, and a pollen trail. Spacing and type scale with the viewport height, so the first view of every page
fits the screen without a scrollbar; only results and the long "How it works" details scroll.

The hero has **no WebGL fallback on purpose**: it is the demo. It was optimised for speed with output pixel-identical to the
original (about 13% faster by default, 23% with back-face culling on a mid-range laptop GPU). See
`frontend/public/landing/licenses/` for the notes.

---

## Data and evaluation

1,000 labelled messages (500 scam, 500 genuine) in English and Hinglish, with flag types and explanations in both languages.
They are **synthetic** and templated, forming about 51 families of near-identical messages, so we do not hide behind them:

- `backend/scripts/prepare_dataset.py` removes label-leaking placeholders (`[Student Name]` only appeared in genuine rows,
  `XXXXXXXXXX` only in scams) and splits by **family**: train 570, dev 188, test 242. No near-copy of a test message is ever
  seen while tuning.
- `backend/data/hard_cases.jsonl` holds 24 hand-written messages that are not from the dataset, an honest "new wording" check.
- Rule: train for writing rules and the model, dev for tuning and the CI gate, **test only for final numbers**.

`cd backend && python scripts/eval.py --split test` prints the confusion matrix. A score of 70 or more counts as "scam".

| Date | Mode | Split | Messages | Caught | Missed | False alarms |
|---|---|---|---|---|---|---|
| 11 Dec | rules + classifier (no AI) | dev | 188 | 90 of 98 | 8 | 0 of 90 |
| 11 Dec | rules + classifier (no AI) | test | 242 | 69 of 108 | 39 | 0 of 134 |
| 11 Dec | rules + classifier (no AI) | hard | 24 | 2 of 12 | 10 | 0 of 12 |
| <date> | full (AI on) | test | 242 | <x> | <y> | <z> |
| <date> | full (AI on) | hard | 24 | <x> | <y> | <z> |

What this shows: rules and the learned model never raise a false alarm, but they miss scams worded in ways they have not
seen (the test split, and especially the hard set). That is exactly why the AI is the main signal and the other three are the
explainable safety net that keeps working when the AI is down. The full-AI rows get filled in once the AI engine lands.

---

## Project status

| Area | State |
|---|---|
| Frontend (landing, `/check`, `/buy`, `/how`) | Built. Lint, typecheck and production build pass. |
| Dataset pipeline, learned model, link look-ups, catalogue, cache, eval, CI, Render blueprint | Built and merged. |
| AI engine: rules, prompt, Gemini call, score fusion, API routes | **In progress** (Sahil). The backend cannot start until these land. |
| Deployment (Vercel + Render), live URL, demo video | Not yet. |

Until the AI engine lands, `/check` and `/buy` show a friendly "can't reach the server" message.

---

## Run it locally

```bash
# backend (needs the AI engine files to start)
cd backend && python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env          # add GEMINI_API_KEY to enable the AI
uvicorn app.main:app --reload --port 8000

# frontend (second terminal)
cd frontend && cp .env.example .env.local   # NEXT_PUBLIC_API_URL -> the backend
npm install && npm run dev                  # http://localhost:3000
```

`NEXT_PUBLIC_API_URL` is baked in at build time. Never put a key in it.

## Tests and checks

```bash
cd backend && python scripts/prepare_dataset.py && pytest -q   # dataset, classifier, quality gate (rules-only, no key needed)
cd frontend && npm run lint && npm run typecheck && npm run build
```

CI (`.github/workflows/ci.yml`) runs both on every pull request and every push to `main`.

## Repository map

```
backend/    FastAPI app, dataset pipeline, classifier, catalogue, eval and tests
frontend/   Next.js 16 app: app/ (pages), components/ (Dock, Ambient, cards), lib/ (API client, zod contract, demo data)
            public/landing/  the static 3D landing page, with its licences
render.yaml Render blueprint for the API
tools/      scaffold helper
```

## Known limits

- The dataset is synthetic and templated; real-world wording varies more (see the hard set).
- Rules are patterns and can miss new wording. WHOIS can fail or be blocked (cached demo domains still work).
- English and Hinglish only. A low score is a signal, never a guarantee.
- Catalogue prices are approximate. The demo domains `earn-daily.xyz` and `quick-task-pay.top` use cached ages (9 and 4 days).

## Credits and licences

- Landing hero based on **Sylva: Living Green** from [ThreeUI](https://threeui.com) (MIT), re-themed and optimised for ArthSahayak.
  Licences for it, the Lexend font (OFL) and three.js (MIT) are in `frontend/public/landing/licenses/`.
- Built with Next.js, React, Tailwind CSS, zod, FastAPI, a NumPy logistic regression, and Google Gemini.
- Commits are made through the [OxCode](https://www.oxcode.ai/) agent.
