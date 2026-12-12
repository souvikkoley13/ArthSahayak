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

1. She pastes the message. ArthSahayak scores it **100 / 100, likely a scam**, and marks the paid-task offer, the pay, the fee, the
   Telegram-only contact and the "only 10 seats" pressure. The site in the link was registered 9 days ago.
2. It shows a real alternative instead: a Rs 1,500 poster-design gig.
3. She then checks Rs 4,000 earbuds in **Before you buy** and gets a Rs 1,399 pick plus a nudge: *25 canteen lunches*.

Total: **Rs 2,601 saved and one scam avoided, in under a minute.** Try it with `/check?demo=priya`.

---

## What you can do

| Page | What it does |
|---|---|
| `/` | Landing page: a living-moss 3D hero that fits any screen, with a floating dock to every tool. The play button opens Before you buy. |
| `/check` | Paste a message or upload a screenshot. Score dial, highlighted red flags, safer gigs, a shareable result card. |
| `/buy` | **Before you buy**: cheaper picks, student perks, and the price in canteen lunches. |
| `/how` | How the score is built: four signals, the 11 red flags, what each score band means. |

- Reads **screenshots**: Gemini (vision) reads the text and translates it to English, then it is scored like a pasted message.
- Works in **English and Hinglish**, with a toggle for the explanations.
- The result card shares only the score and a link, never the message.
- Accessible by default: skip link, labelled controls, 44 px touch targets, `aria-live` results, reduced-motion support.

---

## How the score works

One message in, three independent signals, one explainable score out.

```
Student phone -> Next.js (Vercel) -> FastAPI (arthsahayak_backend/)
   |- classifier_model.py  multilingual MiniLM embedding (ONNX Runtime, memory-mapped) -> saved scikit-learn classifier
   |                       screenshots: Gemini vision reads + translates the picture -> same classifier
   |- red_flags.py         11 plain red-flag rules with exact character spans, English + Hinglish reasons, negation guard
   `- domain_age.py        links in the message -> domain age (cached demo domains, then live WHOIS)
 -> analyze.py fuses them -> catalog.py (safer gigs, cheaper picks)
```

| Signal | What it does |
|---|---|
| **Trained classifier** | Embeds the whole message and returns a scam probability. Over-confident on genuine messages, so it is calibrated (see below). |
| **Red-flag rules** | 11 flag types: upfront fee, unrealistic pay, off-platform contact, urgency, UPI collect request, short link, suspicious link, no interview, paid-task scam, impersonation, requests for OTP/Aadhaar/bank details. Each hit is an exact span, so highlights always land on real words. A negation guard stops "no registration fee" from counting. |
| **Domain age** | Every untrusted link gets an age (`data/domain_cache.json`, then live WHOIS). A site made last week is flagged and adds a bump (under 30 days +15, under 180 days +8). Well-known domains (Internshala, LinkedIn, gov.in, ...) are never looked up. |

**Fusion** (`arthsahayak_backend/app/services/analyze.py`): the classifier probability is Platt-calibrated (constants fitted on the
train split by `scripts/calibrate_fusion.py`); if no rule fired at all, the classifier's verdict counts only 60%, so a high score always
comes with at least one listed reason; then noisy-OR with the rule score, plus the domain bump, clamped to 0 to 100.

| Score | Meaning |
|---|---|
| 0 to 34 | Looks safe |
| 35 to 69 | Be careful |
| 70 to 100 | Likely a scam |

**If the classifier cannot load** the answer still comes back from rules + domain age and the app says so (`mode: "rules_only"`).
A screenshot that cannot be read returns a clear 503 with "paste the text instead".

### API

The frontend uses these (contract mirrored by zod in `frontend/lib/api.ts`):

- `POST /analyze` takes `{ text? (max 5,000 chars), image_b64? (raw base64 or data URL; PNG/JPEG/WebP, max 5 MB), lang: "en" | "hinglish" }` and returns
  `{ score, band, text, flags[{start,end,type,reason,source}], domains[], explanation, alternatives[], signals{llm,rules,domain,model}, mode }`.
  Flag offsets are positions in the returned `text` (UTF-16 units, so emoji don't shift highlights), sorted and never overlapping.
  A screenshot wins over text; `text` is then the English text read from the picture.
- `POST /before-you-buy` takes `{ product, price, budget? }` and returns `{ picks[], perks[], nudge, saving }` from a curated catalogue
  (set `LIVE_DEALS=true` to also try the live retailer search).
- `GET /health` returns `{ status, service }`. Errors are `{ "detail": "human readable" }` (422 bad input, 413 too large, 415 wrong file type, 503 engine unavailable).

The lower-level routes `POST /api/scam/text`, `POST /api/scam/image` and `POST /api/deals/search` stay available; see
`arthsahayak_backend/BACKEND_DOCUMENTATION.md`.

### Switches for judging day

| Switch | Effect |
|---|---|
| missing `GEMINI_API_KEY` | text checks work; screenshots answer 503 |
| `OCR_ENGINE=easyocr` | original local OCR instead of Gemini (needs `requirements-ocr.txt`, about 1 GB more RAM) |
| `WHOIS_LIVE=false` | use cached domain ages only |
| `LIVE_DEALS=true` | "Before you buy" also tries the live retailer search (slow, may be blocked) |
| delete `arthsahayak_backend/scam_classifier.pkl` | `rules_only` mode |

---

## The design

The landing page is a static 3D scene (three.js, a procedural moss root, liquid-metal buttons) served at `/` through a rewrite.
Every app page shares the same atmosphere: one floating dock with the tree mark, the same moss roots, drifting vapor that
parts around your cursor, and a pollen trail. Spacing and type scale with the viewport height, so the first view of every page
fits the screen without a scrollbar; only results and the long "How it works" details scroll.

### Visual system: liquid glass + neo-brutalism

One rule: **glass is the surface, brutalism is the signal.**

| | Liquid glass | Neo-brutalism |
|---|---|---|
| Used for | every container: form plates, result cards, info cards, wells, chips, inputs | the few things to notice: the verdict stamp, the score, highlighted phrases, flag numbers, savings, primary buttons, Demo / Your turn tags |
| Look | translucent pale glass, large soft corners, lit bevel top-left and dim bevel bottom-right, glare, blur + saturation of the moss behind | solid flat colour, small hard corners, dark outline, hard 2 px shadow down-right (the dim side of the bevel) |
| Motion | fluid | snaps: the stamp lands with a thud after the gauge fills, highlights stamp on one by one, buttons press in 2 px |

Two brutalist tiers only: hairline (labels, number badges: 1.5 px outline, no shadow) and block (2 px outline + 2 px shadow).
Colour means one thing: **red** = scam / flagged, **yellow** = look closer or act, **lime** = safe / saved, **cream** = neutral.
Secondary actions are glass chips; primary actions are brutalist blocks. The score gauge is ten outlined blocks that fill with
the score, and the result cards are tinted by the verdict (red, yellow or green wash).
Everything lives in `frontend/app/globals.css` (`.plate`, `.lg-chip`, `.lg-field`, `.brut-*`) and falls back to opaque
cards under `prefers-reduced-transparency`. The landing's play button opens **Before you buy** with Priya's earbuds example.

The hero has **no WebGL fallback on purpose**: it is the demo. It was optimised for speed with output pixel-identical to the
original (about 13% faster by default, 23% with back-face culling on a mid-range laptop GPU). See
`frontend/public/landing/licenses/` for the notes.

---

## Data and evaluation

1,000 labelled messages (500 scam, 500 genuine) in English and Hinglish, with flag types and explanations in both languages.
They are **synthetic** and templated, forming about 51 families of near-identical messages, so we do not hide behind them:

- `backend/scripts/prepare_dataset.py` removes label-leaking placeholders and splits by **family**: train 570, dev 188, test 242.
- `backend/data/hard_cases.jsonl` holds 24 hand-written messages that are not from the dataset, an honest "new wording" check.
- Rule: train for fitting (rules written from it, calibration fitted on it), dev for choosing, **test only for final numbers (run once)**.

`cd arthsahayak_backend && python scripts/calibrate_fusion.py` reproduces every number below with the real classifier.
A score of 70 or more counts as "scam". Run on 13 Dec 2026, WHOIS off, fusion frozen; the test split was run once.

| Split | Signal | Scams caught (>= 70) | False alarms (>= 70) | Flagged "be careful" or worse |
|---|---|---|---|---|
| dev (188) | classifier alone | 69 of 98 | 8 of 90 | 82 of 90 genuine |
| dev (188) | rules alone | 57 of 98 | 0 of 90 | 0 of 90 genuine |
| dev (188) | **fused (what the app serves)** | **98 of 98** | **0 of 90** | 3 of 90 genuine |
| test (242, run once) | classifier alone | 78 of 108 | 1 of 134 | 38 of 134 genuine |
| test (242, run once) | rules alone | 38 of 108 | 0 of 134 | 0 of 134 genuine |
| test (242, run once) | **fused** | **72 of 108** | **1 of 134** | 29 of 134 genuine |
| hard (24, hand-written) | classifier alone | 8 of 12 | 3 of 12 | 7 of 12 genuine |
| hard (24, hand-written) | rules alone | 0 of 12 | 0 of 12 | 0 of 12 genuine |
| hard (24, hand-written) | **fused** | **6 of 12** | **0 of 12** | 4 of 12 genuine |

What this shows, without spin:
- The classifier is useful but over-confident: it puts many genuine messages in the 40 to 70 range. Rules never false-alarm on our
  data but miss new wording (hard set: 0 of 12 alone).
- Fusion is a deliberate trade of recall for fewer false alarms. On the test split it catches 72 instead of 78 scams at the same
  1 false alarm, and flags 29 instead of 38 genuine messages as "be careful". On the hard set it removes all 3 false alarms but
  misses 2 more scams.
- Weak spots: new wording with no visible red flag (the classifier's verdict is capped below "likely a scam"), and genuine messages
  that mention fees, Telegram or deadlines.
- No LLM is used for scoring. Gemini only translates the text read from a screenshot.

---

## Project status

| Area | State |
|---|---|
| Frontend (landing, `/check`, `/buy`, `/how`) | Built. Lint, typecheck and production build pass. |
| API (`arthsahayak_backend/`): classifier, OCR, rules, fusion, domain age, catalogue, frontend adapter | Built, 42 tests pass, run end to end against the frontend locally. |
| Dataset pipeline and classifier tooling (`backend/`) | Built; used for the evaluation above. |
| Deployment (Vercel + Render free), live URL, demo video | Config ready (`render.yaml`, keep-alive workflow); not deployed yet. |

---

## Run it locally

```bash
# API (Python 3.12)
cd arthsahayak_backend && python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python scripts/fetch_models.py   # once: downloads + converts the embedding model (about 230 MB, 35 s)
cp .env.example .env             # add GEMINI_API_KEY to enable screenshots
uvicorn app.main:app --port 8000

# frontend (second terminal)
cd frontend && cp .env.example .env.local   # NEXT_PUBLIC_API_URL -> http://localhost:8000
npm install && npm run dev                  # http://localhost:3000
```

`NEXT_PUBLIC_API_URL` is baked in at build time. Never put a key in it.

**Deploying on Render free (512 MB):** the API is sized for it: measured peak 265 MB with 10% of a CPU and no out-of-memory kills.
The embedding model is memory-mapped, screenshots are read by Gemini instead of a local OCR, and the model is downloaded at
build time. A free service sleeps after 15 minutes without traffic, so `.github/workflows/keepalive.yml` pings `/health` every
10 minutes (set the repo variable `API_URL`), and the web app also pings it on every page load.

## Tests and checks

```bash
cd arthsahayak_backend && pip install -r requirements-test.txt && python -m pytest -q   # 42 tests, no ML stack needed
cd backend && python scripts/prepare_dataset.py --check && python -m pytest -q tests/test_classifier.py
cd frontend && npm run lint && npm run typecheck && npm run build
```

CI (`.github/workflows/ci.yml`) runs the three jobs `backend`, `data-tools` and `frontend` on every pull request and every push to `main`.

## Repository map

```
arthsahayak_backend/  the API: FastAPI app, classifier module, slim embedder, red-flag rules, fusion, catalogue, tests
backend/              dataset, splits, hashed-feature classifier, eval tooling (research and evaluation data)
frontend/             Next.js 16 app: app/ (pages), components/ (Dock, Ambient, cards), lib/ (API client, zod contract, demo data)
                      public/landing/  the static 3D landing page, with its licences
render.yaml           Render blueprint for the API
tools/                scaffold helper
```

## Known limits

- The dataset is synthetic and templated; real-world wording varies more (see the hard set).
- Rules are patterns and can miss new wording; the classifier is over-confident on genuine messages. A low score is a signal, never a guarantee.
- WHOIS can fail or be blocked (cached demo domains still work). Screenshot reading depends on Gemini's free-tier quota; text checks do not.
- English and Hinglish only. Catalogue prices are approximate. The demo domains `earn-daily.xyz` and `quick-task-pay.top` use cached ages (9 and 4 days).
- The saved classifier (`scam_classifier.pkl`) was trained by a teammate on separate labelled data whose provenance still needs to be written up.

## Credits and licences

- Landing hero based on **Sylva: Living Green** from [ThreeUI](https://threeui.com) (MIT), re-themed and optimised for ArthSahayak.
  Licences for it, the Lexend font (OFL) and three.js (MIT) are in `frontend/public/landing/licenses/`.
- Built with Next.js, React, Tailwind CSS, zod, FastAPI, ONNX Runtime, SentencePiece, scikit-learn, and Google Gemini.
- Commits are made through the [OxCode](https://www.oxcode.ai/) agent.
