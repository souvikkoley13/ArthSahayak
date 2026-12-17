# ArthSahayak FastAPI backend

Two independent services are exposed through one FastAPI app:

- Scam detection: `POST /api/scam/text`, `POST /api/scam/image`
- Student deal finder: `POST /api/deals/search`
- Health: `GET /health`
- Interactive API documentation: `/docs`

The original non-AI deal-finder implementation is preserved in `model2.py`. The scam model's OCR, embedding, classifier and Gemini client are loaded lazily in `classifier_model.py` so importing the API does not immediately load all ML resources. Gemini is only used for the existing image-message translation step; text prediction uses the trained classifier.

## Frontend routes (what the Next.js app calls)

- `POST /analyze`: text or a base64 screenshot -> `{ score, band, text, flags[], domains[], explanation, alternatives[], signals, mode }`
- `POST /before-you-buy`: `{ product, price, budget? }` -> `{ picks[], perks[], nudge, saving }`

Semi-final additions (same contract file): `POST /read-product` (a product screenshot to `{name, price, mrp, store}` with Gemini vision) and `POST /parse-spends` (the money diary:
rules first, Gemini only for the leftovers) and `POST /transcribe` (voice typing: a short voice note to text with Gemini, no language setting); `POST /before-you-buy` also takes `mrp` and returns `discount_check` and `next_sale`. A circuit breaker (`app/services/breaker.py`) stops the Gemini-backed
features from calling Gemini for 45 s after two failures in a row. See `docs/DETAILS.md` ("Semi-final additions") at the repo root.

They mirror `frontend/lib/api.ts` field for field and are built from the saved classifier, the red-flag rules (`app/services/red_flags.py`),
domain age (`app/services/domain_age.py`), fusion (`app/services/analyze.py`) and the catalogue (`app/services/catalog.py`).
See section 10 of `BACKEND_DOCUMENTATION.md`. `python scripts/calibrate_fusion.py` reproduces the evaluation numbers.

## Model artifact

`scam_classifier.pkl` (a scikit-learn `LogisticRegression` plus label encoder, trained with scikit-learn 1.8.0, hence the pin in
`requirements.txt`) is committed here. Set `SCAM_MODEL_PATH` to use another file. The classifier needs the multilingual MiniLM
embedding model: `python scripts/fetch_models.py` downloads it once into `models/minilm/` (git-ignored) and converts it so it can be
memory-mapped (see `app/model_store.py`). The API loads it in the background at startup and fetches it itself if it is missing.

## Setup (Windows PowerShell)

Use Python 3.11 or 3.12 for the first deployment build and verify that EasyOCR/PyTorch wheels are available for your chosen runtime. Python 3.12 is verified (all tests pass and the full stack runs); other versions must be tested before use. The runtime fits in 512 MB (peak 265 MB measured), so it runs on Render's free plan.

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
Copy-Item .env.example .env
# Edit .env and set GEMINI_API_KEY if image translation is required.
uvicorn app.main:app --reload
```

Open `http://127.0.0.1:8000/docs` for interactive API docs.

## Run tests

```powershell
pytest -v
```

Tests mock model/search calls; they do not scrape retailers or download ML models. Run separate manual smoke tests for live integrations.

## API examples

### Text scam check

```json
{"message":"Your account is blocked. Verify your details immediately."}
```

### Deal search

```json
{
  "product":"Sony WH-CH720N headphones",
  "found_price":7990,
  "budget":6500,
  "product_url":null
}
```

### Screenshot upload

Send `multipart/form-data` with field name `file`. JPEG, PNG and WebP are accepted, up to `MAX_IMAGE_BYTES`.

## Frontend configuration

Set the Vercel environment variable `NEXT_PUBLIC_API_URL` to the deployed API origin. Set `FRONTEND_ORIGINS` on the backend to the exact Vercel origin (and localhost origins for development). Do not put Gemini keys in frontend environment variables.

The frontend can send a JSON `POST` to `${NEXT_PUBLIC_API_URL}/api/scam/text` with
`{"message":"..."}`. Successful text and image scam responses include the existing
`prediction`, `scam_probability` (percentage), and `risk` fields, plus:

- `reasoning`: a readable summary of the classifier result and detected indicators.
- `signals`: matched indicator labels, which can be displayed as evidence badges.

The classifier does not provide per-word feature attribution. The indicators are
English-language pattern checks, not proof; a `LEGIT` result is not a safety guarantee.
Image requests use `POST ${NEXT_PUBLIC_API_URL}/api/scam/image` with a
`multipart/form-data` field named `file`.

## Deployment notes

- Deploy this folder as a Python service, not as a Vercel static frontend function.
- Ensure the host has enough memory and disk for EasyOCR, FastEmbed and their model assets.
- Set `USE_GPU=false` unless the host provides a supported CUDA GPU.
- Set `GEMINI_API_KEY` only on the backend if image translation is needed.
- Retailer scraping is inherently best-effort; anti-bot/robots restrictions are not bypassed. `No better deals found yet.` is a user-facing summary, not proof that no deal exists anywhere.
- The in-process cache is not shared between multiple worker processes. Start with one worker unless you move caching to a shared service.
- Add hosting-level request timeouts/rate limits and monitor memory before increasing worker count.
