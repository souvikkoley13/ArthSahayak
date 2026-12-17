> Full technical notes. The short, visual front page is the [README](../README.md).

# ArthSahayak

**Check it before you pay.** Paste a job offer, a DM, an SMS or a screenshot and ArthSahayak scores the scam risk from 0 to 100,
highlights the exact words that look wrong, explains each red flag in English or Hinglish, and points you to something safer.
A second tool, **Before you buy**, finds cheaper picks, shows what a purchase really costs in canteen lunches, reads product screenshots and
calls out a fake "70% off". The semi-final added a **UPI QR check**, a **wishlist** with a 48-day wait and a **money diary** (see
[Semi-final additions](#semi-final-additions-17-dec-2026)).

Built for **Rack It Up 2026**, Theme 02: Student Life & Learning. Team **Merge Conflict Squad**:
Souvik Koley (leader), Sahil Vishwasrao, Sarthak Dey, Ankit Anand.

- **Live app:** https://arthsahayak.vercel.app
- **API health:** https://arthsahayak-api.onrender.com/health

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
| `/check` | Two modes: **Message** (paste a message or upload a screenshot: score dial, highlighted red flags, safer gigs, a shareable result card) and **UPI QR** (scan or upload a QR: who it really pays, why it is a trap). `/check?mode=qr` opens the QR mode. |
| `/buy` | **Before you buy**: price check, fake-discount check, best time to buy, cheaper picks, trusted stores, student perks, the price in canteen lunches. Drop a product screenshot instead of typing. A second view, **Wishlist** (`/buy?view=wishlist`), holds things for 48 days. |
| `/diary` | **Money diary**: say or type what you spent, see what is safe to spend today, where it went, export a CSV. |
| `/how` | How the score is built: four signals, the 11 red flags, what each score band means. |

- Reads **screenshots**: Gemini (vision) reads the text and translates it to English, then it is scored like a pasted message. The same vision reader reads product pages in Before you buy.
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
- `POST /before-you-buy` takes `{ product, price, budget?, mrp?, demo? }` and returns `{ picks[], perks[], nudge, saving, price_check, trend, next_sale, advice, discount_check, stores[], same_item, budget_links[], understood, ai_note }`.
  Gemini (when a key is set) names the product, estimates its usual price and proposes alternatives; the curated catalogue and `data/price_reference.json` always answer
  offline. `mrp` (the struck-through price a page shows) adds `discount_check`. `demo: true` pins the scripted Priya numbers to the offline catalogue.
  Set `LIVE_DEALS=true` to also try the live retailer search.
- `POST /transcribe` takes `{ audio_b64 }` (a short voice note as base64 WAV, MP3, OGG or FLAC, up to 2 MB) and returns `{ text }`, the transcript as one line with amounts as digits. 422 for silence or a bad recording, 413 too long, 415 unsupported format, 503 ("type what you spent instead") when Gemini is unavailable.
- `POST /read-product` takes `{ image_b64 }` (a product-page screenshot, PNG/JPEG/WebP up to 5 MB) and returns `{ name, price, mrp, store }` read by Gemini vision
  (primary model, then the fallback model). 422 when the picture is not a product, 503 with "type it instead" when Gemini is unavailable.
- `POST /parse-spends` takes `{ text (max 2,000 chars), today? }` and returns `{ entries[{item, amount, category, date, kind, source}], unparsed[] }`. Rules read most lines;
  only pieces they cannot read go to Gemini (`source: "ai"`). `today` is the student's own date so *kal* means their yesterday.
- `GET /health` returns `{ status, service }`. Errors are `{ "detail": "human readable" }` (422 bad input, 413 too large, 415 wrong file type, 503 engine unavailable).

The lower-level routes `POST /api/scam/text`, `POST /api/scam/image` and `POST /api/deals/search` stay available; see
`arthsahayak_backend/BACKEND_DOCUMENTATION.md`.

### Switches for judging day

| Switch | Effect |
|---|---|
| missing `GEMINI_API_KEY` | text checks, the QR check, the wishlist and the rule-read diary work; screenshots answer 503, Buy answers offline |
| `OCR_ENGINE=easyocr` | original local OCR instead of Gemini (needs `requirements-ocr.txt`, about 1 GB more RAM) |
| `WHOIS_LIVE=false` | use cached domain ages only |
| `LIVE_DEALS=true` | "Before you buy" also tries the live retailer search (slow, may be blocked) |
| `BUY_AI=false` | "Before you buy" answers from the offline catalogue only (no Gemini) |
| `DIARY_AI=false` | the diary parser uses rules only (pieces it can't read are handed back to the student) |
| `SPEECH_TIMEOUT_S` / `MAX_AUDIO_BYTES` | voice typing: how long to wait for Gemini (default 20 s) and the largest clip accepted (default 2 MB) |
| `GEMINI_BREAKER_FAILS` / `GEMINI_BREAKER_COOLDOWN_S` | after this many failures in a row (default 2) the Gemini-backed features skip Gemini for this long (default 45 s) |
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

- `arthsahayak_backend/scripts/prepare_dataset.py` removes label-leaking placeholders and splits by **family**: train 570, dev 188, test 242.
- `arthsahayak_backend/data/eval/hard_cases.jsonl` holds 24 hand-written messages that are not from the dataset, an honest "new wording" check.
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
- No LLM is used for the scam score. Gemini only reads and translates screenshots, and (semi-final) powers the Before-you-buy product expert, the product-page reader and the diary's leftover lines. All of those fall back offline.

---

## Project status

| Area | State |
|---|---|
| Frontend (landing, `/check` with QR mode, `/buy` with wishlist, `/diary`, `/how`) | Built and deployed on Vercel. Lint, typecheck, 115 unit tests and the production build pass. |
| API (`arthsahayak_backend/`): classifier, rules, fusion, domain age, catalogue, screenshot reader, diary parser, frontend adapter | Built and deployed on Render (free plan). 195 tests pass (3 skip without the ML stack). |
| Dataset pipeline and evaluation data (`arthsahayak_backend/data/eval/`) | Built; used for the evaluation above. |
| Deployment | Live: https://arthsahayak.vercel.app and https://arthsahayak-api.onrender.com. A self-restarting GitHub heartbeat plus a ping from open tabs keep the free server awake. |

---

## Semi-final additions (17 Dec 2026)

Three tools were added to the same app, plus resilience work. All three keep their data in the browser (localStorage) and have no accounts.

### UPI QR check (`/check?mode=qr`)

- **Reading the QR** (`frontend/lib/qr.ts`, `components/QrScanner.tsx`): the browser's `BarcodeDetector` where it exists, else [jsQR](https://github.com/cozmo/jsQR). A phone opens a modal camera pop-up that
  reads a frame every ~350 ms and closes itself on the first code; a photo or screenshot upload works too (and is the fallback when the camera is blocked). Nothing is uploaded.
- **Judging it** (`frontend/lib/upi.ts`): the `upi://pay` link is parsed (`pa` UPI ID, `pn` name, `am` amount, `tn` note, `mc` merchant code) and scored like the message check: each flag has a weight,
  combined with a noisy-OR (`score = 100 * (1 - product(1 - w/100))`), same bands (0 to 34 safe, 35 to 69 careful, 70 to 100 scam).

| Flag | Weight | Notes |
|---|---|---|
| you were told this QR pays you | 92 | The student's answer to *Why do you have this QR?* is "refund, prize or payment". A UPI QR can only send money. |
| AutoPay mandate / collect request | 70 | `upi://mandate` and `upi://collect` links |
| "refund", "prize", "KYC", "OLX"... in the note or name | 65 (25 when the student says it is a friend) | |
| name does not match who the sender claimed to be | 55 | optional field *Who says they sent it?* |
| name sounds official but there is no shop code | 40 | |
| amount already filled in, paying a person | 35 (15 for a friend; 10 for a registered shop) | |
| malformed (no UPI ID) | 60 | |
| unusual UPI handle | 15 | not one of the common bank or app handles |
| pays a person, not a registered shop | 10 | not shown for a friend; "shop" intent shows a softer 15 |

  A QR that holds a website is handed to the message check (`/check?text=...`), which runs it straight away. Three demo QRs (refund scam 94 when the sender is claimed to be Amazon and 88 without a claim, OLX scam 80, canteen 0)
  exist as sample buttons and as PNGs in `frontend/public/samples/` (made by `tools/make_sample_qrs.py`). Limits: we cannot see who owns a UPI ID, and a merchant code can be faked.

### Screenshot buy check, fake discount and best time (`/buy`)

- `POST /read-product` (above) reads a product page into `{name, price, mrp, store}`. The reply is untrusted: JSON only, links stripped, prices validated, an MRP at or below the price dropped.
- `POST /before-you-buy` with `mrp` adds `discount_check` (`app/services/price_intel.py`, `discount_check()`): it compares the page's discount with the product's **usual price**.

| Case | Verdict |
|---|---|
| MRP is 1.4x the usual price or more **and** the price is within 15% below usual or higher | `inflated` ("Fake discount"), with the real saving against the usual price (or "nothing", or "X% above") |
| price is more than 15% below usual | `real` |
| otherwise | `fair` |
| usual price unknown and the page claims 40% off or more | `unknown` (a gentle "check it") |

  The usual price is the curated reference (`data/price_reference.json`, with six monthly points) or, for products not in it, Gemini's estimate, labelled as an estimate. **These are not live prices.**
- The **best time to buy** is the existing advice engine (`advice`: buy soon, wait, skip, careful, fine), now labelled as such, plus `next_sale` (the next big Indian online sale, for electronics) sent even without a price history.
- `frontend/components/Wishlist.tsx`, `frontend/lib/wishlist.ts`: an item waits 48 days (`/buy?fast=1` makes it one minute for demos). It remembers the usual price, the cheapest month of the six-month history, the advice and the sale date from the check, shows a
  *Best time to buy* call, lets the student **Update price** (re-runs the check, shows "Rs 300 lower than when you saved it"), **Remind me** (an `.ics` calendar file for the end of the cool-off and, when the advice is
  "wait", for the sale), and counts dropped items as **Saved by waiting**. It does not track prices by itself.

### Money diary (`/diary`)

- `POST /parse-spends` (`app/services/spend_parser.py`): rules first. A bank or UPI debit SMS is read by one pattern; other text is split into pieces (comma, "aur", "and", "+", new line, Devanagari "और"), each piece needs one amount
  (`₹120`, `rs 120`, `1.2k`, `2 sau`, `1 hazaar`, Devanagari `सौ` and `हज़ार`) and the words around it become the item, whose keywords pick a category. *kal* and *parso* (and कल, परसों) set the date from the
  student's own today. Roman-Hindi number words are understood too (*do sau 99* = 299, *dedh hazaar* = 1,500, *ek hazaar 200* = 1,200). Only pieces with no readable amount go to Gemini, as untrusted data, JSON only. Every entry says `source: "rule" | "ai"`.
  **13 of the 14 example lines in `tests/test_new_features.py` are read by rules alone** (a small set; a test keeps it at 85% or more).
- `frontend/lib/diary.ts`: entries plus a plan (*"I have Rs 1,800 for 12 days"*). Safe to spend today = (money not yet spent before today) / days left. Pace: at the average spend so far, how many days the money lasts and
  how far short that is (shown only after 2 days of data). Last 7 days, categories, CSV export (cells that start with `=`, `+`, `-` or `@` are neutralised), *Load Priya's week* sample.
- **Voice typing** (`POST /transcribe`, `app/services/speech_reader.py`, `frontend/lib/audio.ts`, `useVoiceNote.ts`): the browser reads the microphone as raw samples (an AudioWorklet, with a ScriptProcessor fallback), `lib/phrases.ts` finds the **pauses** (50 ms frames, a 0.6 s pause ends a phrase, the first 0.3 s teaches it the room's noise, a short blip is ignored, a monologue is cut at 15 s) and each phrase is resampled to 16 kHz mono WAV and sent to `POST /transcribe` **while the student is still talking** (at most 2 calls at once); the API hands it to Gemini (audio in) with a prompt that asks for a one-line transcript with amounts as digits, items kept, Hindi in Roman letters. No language is chosen: Gemini hears English, Hindi and Hinglish, even mixed. Each phrase's text is added to the box in the order spoken (an item still waiting for its amount joins the next phrase, a lone "rupees" stays with the amount before it); after Stop the whole text goes through the normal parser and the student edits the rows before saving. Where the browser has speech recognition (`lib/speechPreview.ts`: desktop Chrome, Edge, Safari; not Firefox, and not phones, where running it next to our own capture can silence one of them) a rough instant **"Hearing:" line** shows the words as they are said and is replaced by Gemini's text. If no pause is ever found the whole recording goes as one clip. Lag is the 0.6 s pause plus Gemini's 1.5 to 4 s per phrase. The prompt treats the audio as untrusted; recordings are capped at 60 s, each phrase at 2 MB, nothing is stored; a Gemini breaker makes it fail fast ("type it instead") during an outage. **A silent clip never reaches Gemini**: the browser checks the loudness after decoding and the server checks a WAV's peak (`SPEECH_SILENCE_PEAK`), because a model asked to transcribe silence invents a plausible line (it once returned "maggi 20"). While recording, a live level bar proves the microphone hears you, a "can't hear any sound" hint appears after a few silent seconds, and a failed microphone (blocked, none found, busy, not on https) is explained right under the Speak button.
- **Money kept** (`frontend/lib/impact.ts`): Saved by waiting (wishlist) plus the scam QRs the student scanned or uploaded (not the demo buttons), shown on the diary.

### Clear buttons and layout

Every input screen has a **Clear** (cross) chip that appears once there is something to clear: Check (message, screenshot and result), the QR mode, Before you buy and the diary box. The demo chips sit on the right of each form, and the Check form shows "Explain the result in" above the English / Hinglish switch, next to the Check button.

### Resilience

- **Gemini circuit breaker** (`app/services/breaker.py`): the Before-you-buy AI, the screenshot reader, the voice reader and the diary leftovers each stop calling Gemini for 45 s after two failures in a row (503 "high demand", timeouts,
  quota), so an outage never makes a request wait out the model's timeout. A model answering "that is not a product" is not an outage.
- **Free-server wake-up:** `.github/workflows/keepalive.yml` is a chain (one run pings `/health` every 4 minutes for about 5h40m, then starts the next run), because GitHub's own cron ran it only about 6 times in 4 days.
  The web app also pings `/health` every 4 minutes while a tab is visible, and the Check loading card says plainly when the server is waking up.
- **Local storage is safe to fail:** `frontend/lib/store.ts` validates what it reads, survives corrupt data and blocked or full storage (it keeps the data in memory for the visit), and updates every open tab.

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
cd arthsahayak_backend && pip install -r requirements-test.txt && python -m pytest -q   # 195 tests (3 skip without the ML stack), no ML stack needed
cd arthsahayak_backend && python scripts/prepare_dataset.py --check
cd frontend && npm run lint && npm run typecheck && npm test && npm run build              # 115 unit tests
cd frontend && LIVE_API=http://localhost:8000 npm test                                    # also checks the running API against the app's schemas (LIVE_VISION=1 adds one real Gemini read)
```

CI (`.github/workflows/ci.yml`) runs the jobs `backend` (pytest + dataset check) and `frontend` (lint, typecheck, unit tests, build) on every pull request and every push to `main`.

## Repository map

```
arthsahayak_backend/  the API: FastAPI app, classifier module, slim embedder, red-flag rules, fusion, catalogue, tests
frontend/             Next.js 16 app: app/ (check, buy, diary, how), components/ (Dock, Ambient, QrCheck, QrScanner, Wishlist, cards),
                      lib/ (API client + zod contract, upi, qr, diary, wishlist, store), tests/ (vitest)
                      public/landing/  the static 3D landing page, with its licences; public/samples/  demo QR codes and a sample product page
render.yaml           Render blueprint for the API
tools/                make_sample_qrs.py, make_sample_product.py (regenerate the demo images)
```

## Known limits

- The dataset is synthetic and templated; real-world wording varies more (see the hard set).
- Rules are patterns and can miss new wording; the classifier is over-confident on genuine messages. A low score is a signal, never a guarantee.
- WHOIS can fail or be blocked (cached demo domains still work). Screenshot reading depends on Gemini's free-tier quota; text checks do not.
- English and Hinglish only (the diary also reads common Hindi words in Devanagari). Catalogue prices are approximate; usual prices are curated or estimated ranges, not live prices, and the wishlist does not track prices.
- The QR check cannot see who owns a UPI ID and a merchant code can be faked: it is a heuristic. Camera scanning needs a secure page (the live site is); iPhone Safari uses the jsQR fallback.
- Diary, wishlist and the money-kept tally live in the browser: clearing site data erases them (the diary exports to CSV). Voice typing needs a microphone, a browser that can record, and Gemini reachable (it says "type it instead" otherwise).
- Gemini's free tier has bad minutes (503, 504, 429): the circuit breaker makes the app fall back quickly, but screenshot reading can answer "type it instead". The demo domains `earn-daily.xyz` and `quick-task-pay.top` use cached ages (9 and 4 days).
- The saved classifier (`scam_classifier.pkl`) was trained by a teammate on separate labelled data whose provenance still needs to be written up.

## Credits and licences

- Landing hero based on **Sylva: Living Green** from [ThreeUI](https://threeui.com) (MIT), re-themed and optimised for ArthSahayak.
  Licences for it, the Lexend font (OFL) and three.js (MIT) are in `frontend/public/landing/licenses/`.
- Built with Next.js, React, Tailwind CSS, zod, FastAPI, ONNX Runtime, SentencePiece, scikit-learn, and Google Gemini.
- Commits are made through the [OxCode](https://www.oxcode.ai/) agent.
