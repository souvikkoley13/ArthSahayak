# ArthSahayak Backend Documentation

This handoff describes the FastAPI backend as it exists in this workspace. The
deal finder and scam-analysis routes are implemented separately and share one
FastAPI application. Examples below describe the API contract; external retailer
results and model predictions vary at runtime.

## 1. Project Overview

### What ArthSahayak does

ArthSahayak provides backend services for:

1. Scam-message risk analysis from text or an uploaded screenshot.
2. Student deal discovery for a product across supported Indian retailers.

The backend validates frontend requests, runs the applicable processing pipeline,
and returns JSON suitable for a web client. It is not the Vercel frontend and
should be deployed as a Python web service.

### Technologies

| Area | Libraries / technology | Use in this project |
|---|---|---|
| HTTP API | FastAPI, Uvicorn, Starlette | Routes, request validation, ASGI serving, and thread-pool handoff for blocking work |
| Data validation | Pydantic | Scam and deal request/response models |
| Scam image OCR | EasyOCR | Reads English, Hindi, and Marathi text from images |
| Text features | FastEmbed, NumPy, scikit-learn normalization | Produces and normalizes text embeddings for the classifier |
| Scam classifier artifact | joblib, scikit-learn-compatible estimator and label encoder | Loads the saved classifier and produces label probabilities |
| Image translation | Google Gen AI Python SDK | Translates extracted text into English before image-message classification |
| Deal discovery | `ddgs`, requests, BeautifulSoup | Searches for retailer pages and parses retailer HTML |
| Configuration | `python-dotenv`, environment variables | Loads local `.env` configuration and deployment settings |
| Tests | pytest, FastAPI `TestClient` | Unit and API-level tests |

`requirements.txt` is the authoritative dependency list. The deal finder does
not use an AI model or LLM.

### Architecture and folder structure

```text
arthsahayak_backend/
|-- app/
|   |-- main.py                  # FastAPI app, CORS, root redirect, health route
|   |-- config.py                # dotenv and application environment settings
|   |-- api/
|   |   |-- scam_routes.py       # text and image scam endpoints
|   |   `-- deal_routes.py       # deal search endpoint and response assembly
|   |-- schemas/
|   |   |-- scam.py              # scam request/response Pydantic models
|   |   `-- deals.py             # deal-search request Pydantic model
|   `-- services/
|       |-- scam_service.py      # lazy adapter to the scam model
|       |-- scam_explanation.py  # rule-based evidence and reasoning
|       `-- deal_service.py      # adapter and manual-suggestion filtering
|-- classifier_model.py          # OCR, translation, embedding, classifier workflow
|-- model2.py                    # conventional product deal finder
|-- scam_classifier.pkl          # serialized classifier and label encoder artifact
|-- tests/
|   |-- conftest.py
|   |-- test_api.py
|   `-- test_scam_explanation.py
|-- .env.example                 # local configuration template; review before sharing
|-- .gitignore                   # ignores .env and local/runtime files
|-- requirements.txt
|-- README.md
`-- BACKEND_DOCUMENTATION.md
```

The scam model module is imported lazily through `app/services/scam_service.py`.
Heavy OCR, embedding, and classifier resources are initialized on the first
scam-analysis call rather than when the API module is imported.

## 2. Backend Features

### A. Scam Text Detection

#### Input and processing

The endpoint accepts a JSON object with one required string field, `message`.
Pydantic requires 1-20,000 characters; the route strips surrounding whitespace
and rejects a blank message. The message is then passed to the FastEmbed embedding
model. There is no explicit translation or timestamp-cleaning stage on the text
endpoint.

`classifier_model.predict_scam()` obtains the embedding, normalizes it, and
passes it to the saved classifier. The classifier's `predict_proba()` output is
used to select the probability for the `SCAM` class. The classifier's predicted
label is decoded using the saved label encoder.

#### Output and explanation

The response contains the predicted label (`SCAM` or `LEGIT`), scam probability
as a percentage from 0 to 100, a risk band, and a readable `reasoning` string
with a `signals` array. The risk and explanation rules are described in
[Risk Classification and Explanation](#c-risk-classification-and-explanation).

#### Endpoint

`POST /api/scam/text`

Request:

```json
{
  "message": "Your account is blocked. Send your OTP immediately to restore access."
}
```

Representative response shape:

```json
{
  "success": true,
  "prediction": "SCAM",
  "scam_probability": 97.4,
  "risk": "VERY HIGH",
  "reasoning": "The classifier marked this message as SCAM (97.4% scam probability; VERY HIGH risk). Detected indicators: request for sensitive credentials or verification codes; urgency or account restriction language. The classifier uses the message as a whole and does not provide per-word attribution; these English-language indicators are pattern checks, not proof.",
  "signals": [
    "request for sensitive credentials or verification codes",
    "urgency or account restriction language"
  ]
}
```

The exact prediction, probability, reasoning, and signals depend on the input and
the loaded model artifact.

### B. Scam Image Detection

#### Upload and processing

The image endpoint accepts one multipart file field named `file`. Accepted MIME
types are JPEG, PNG, and WebP. The route also checks the file signature, enforces
`MAX_IMAGE_BYTES` (5 MiB by default), writes a temporary file, and removes it
after processing.

The image workflow is:

1. EasyOCR reads text using English, Hindi, and Marathi OCR languages.
2. OCR text fragments are joined into `original_text`.
3. Timestamp-like strings are removed and whitespace is collapsed to produce
   `cleaned_text`.
4. The Google Gen AI client translates the message into English, preserving
   URLs, numbers, OTPs, currency, meaning, and tone as requested in its prompt.
5. The translated text is embedded and classified using the same scam classifier
   as the text endpoint.
6. The explanation rules analyze the translated text and append `reasoning` and
   `signals`.

The translation call is currently part of every non-empty image pipeline. It
requires a backend `GEMINI_API_KEY`; translation is not bypassed just because
the OCR text appears to be English. If OCR detects no text, the route returns
422. If model, OCR, embedding, or translation work fails unexpectedly, the
route returns 503.

#### Endpoint

`POST /api/scam/image`

Request format: `multipart/form-data` with a `file` field. Example using curl:

```powershell
curl.exe -X POST "http://127.0.0.1:8000/api/scam/image" `
  -F "file=@message.png"
```

Representative response shape:

```json
{
  "success": true,
  "original_text": "Your account is blocked. Send OTP now.",
  "cleaned_text": "Your account is blocked. Send OTP now.",
  "translated_text": "Your account is blocked. Send OTP now.",
  "prediction": "SCAM",
  "scam_probability": 94.2,
  "risk": "VERY HIGH",
  "reasoning": "Classifier summary and detected indicator explanation.",
  "signals": [
    "request for sensitive credentials or verification codes",
    "urgency or account restriction language"
  ]
}
```

The example text and scores are illustrative; OCR and model results are
input-dependent.

### C. Risk Classification and Explanation

#### Implemented classifier risk bands

`classifier_model.predict_scam()` maps the classifier's probability for the
`SCAM` class to these bands:

| Scam probability | Risk |
|---:|---|
| Less than 20% | `VERY LOW` |
| 20% to less than 40% | `LOW` |
| 40% to less than 60% | `MODERATE` |
| 60% to less than 80% | `HIGH` |
| 80% or higher | `VERY HIGH` |

The API probability is expressed as a percentage (for example, `97.4`), even
though the model probability used to choose the band is in the 0-1 range.

#### Implemented explanation logic

`app/services/scam_explanation.py` generates the explanation after the
classifier returns a label, probability, and risk. It combines:

- The ML classifier's whole-message label, probability, and risk.
- Rule-based English-language pattern checks for:
  - Requests for passwords, PINs, CVVs, bank/card details, OTPs, or verification
    codes.
  - Urgency or account restriction language.
  - Requests to transfer money or pay unexpected fees.
  - Prize, reward, giveaway, or unusually attractive return claims.
  - Links using several common URL-shortening services.

The rule matches are user-facing indicators, not classifier feature
attributions. They are not proof that a message is fraudulent. A `LEGIT`
prediction is explicitly not presented as a guarantee of safety.

#### Not implemented

- Per-word or per-token ML feature attribution.
- A separate trained risk model beyond the scam classifier's probability bands.
- A guarantee that `LEGIT` messages are safe.
- Multilingual rule-based signal patterns. Image text is translated before the
  explanation checks; text requests are checked as submitted.

### D. Product Deal Finder

The deal finder is implemented in `model2.py` and uses conventional search,
retailer-page fetching, HTML/structured-data parsing, and deterministic matching.
It does not use a model or AI service.

#### Request fields and product understanding

`POST /api/deals/search` accepts:

- `product`: 2-200 characters.
- `found_price`: positive number up to 10,000,000.
- `budget`: positive number up to 10,000,000.
- `product_url`: optional valid HTTP(S) URL. When supplied, it can be checked as
  a user-provided retailer listing.

`understand_product()` uses deterministic text rules to derive the product name,
first recognized brand, likely model token, category, listed specifications,
and requested color variant. It builds general, retailer-specific, and fallback
search queries. This is rule-based parsing, not an LLM extraction step.

#### Discovery and supported retailers

Supported retailer domains in the current allowlist:

| Retailer | Domain |
|---|---|
| Amazon India | `amazon.in` |
| Flipkart | `flipkart.com` |
| Croma | `croma.com` |
| Reliance Digital | `reliancedigital.in` |
| Vijay Sales | `vijaysales.com` |

Search queries are sent through the optional `ddgs` package and configured HTML
search providers (DuckDuckGo, Bing, Brave, and Mojeek). Retailer on-site search
is a fallback when no pages were found, subject to the existing robots check.
Search snippets are used for discovery and relevance pre-filtering only; they
are never accepted as price evidence.

Before pages are fetched, the pipeline removes search/category/editorial pages,
uses product-like URL shapes and product title/snippet/model checks to filter
irrelevant candidates, limits duplicate/variant candidates, and caps work per
retailer and per search.

#### Price extraction and verification

For allowed retailer pages, the extractor:

1. Checks `robots.txt`; pages disallowed by the rules are not fetched.
2. Fetches the retailer page and rejects redirects outside the supported
   retailer allowlist.
3. Prefers Product/Offer JSON-LD data.
4. Falls back to product metadata.
5. Optionally checks embedded JSON as a last resort.
6. Accepts prices only when the extracted currency is INR and the candidate
   passes product-title/model matching.
7. Considers availability and excludes unavailable or mismatched listings.

The matching logic checks model identifiers when found, rejects likely
accessories or used/refurbished products when not requested, checks brand and
variant signals, and uses token overlap when no model identifier is detected.
Prices below 25% of the submitted found price are treated as implausibly low and
are not returned as verified.

Verified listings include retailer, product title, price/currency, URL,
availability, seller where found, price source, check time, savings compared
with the submitted price, and cache metadata. Only listings cheaper than the
submitted price and within the given budget are returned as `deals`, sorted by
price and limited to five. A price displayed in a retailer's structured data is
not a guarantee of checkout price, stock, shipping cost, or future availability.

#### Cache handling

The code configures a search-result cache (15 minutes), product-page cache
(10 minutes), negative page-result cache (5 minutes), and robots cache
(60 minutes). Cache persistence is enabled by default and uses a JSON cache
file under the user's cache directory. Cache state is not shared across multiple
worker processes.

#### Blocked and inaccessible pages

HTTP 403/429 responses and bot-check pages are reported as blocked; the scraper
does not bypass anti-bot controls. Other failures (robots exclusion, request
failure, missing price, timeout, etc.) remain available in `diagnostics`.
These conditions mean the listing could not be automatically verified; they
do not establish that no deal exists.

#### `suggested_websites`

The deal API derives a user-facing `suggested_websites` array from
`diagnostics.could_not_check`. It includes entries only when the failure code is
exactly `blocked` or `no_price`, the URL is valid, belongs to an allowed retailer,
and matches the code's product-page URL rules. Search-engine pages, invalid
URLs, non-product retailer pages, and duplicate canonical URLs are excluded.

The first original URL and original retailer name from diagnostics are retained.
The response reason depends on the code:

- `blocked`: “We couldn't automatically access this listing. You can check it
  manually.”
- `no_price`: “We found this product page but couldn't verify its current
  price. Check it manually.”

These are manual exploration suggestions only. They are not represented as
verified listings or better-priced deals. The original `diagnostics` field is
preserved for debugging.

## 3. AI/ML Components and Handoffs

The scam-analysis pipeline is the only AI/ML workflow in this backend. The deal
finder is conventional search and data extraction.

| Component | Purpose and input | Output / next handoff | Library / initialization | Caller |
|---|---|---|---|---|
| EasyOCR | Reads text from a validated image; configured for `en`, `hi`, and `mr` | OCR fragments joined into `original_text` | EasyOCR; `easyocr.Reader(...)` is created lazily in `classifier_model._load_models()` | `classifier_model.detect_message_from_image()` |
| Timestamp cleaning | Removes recognized chat timestamps and collapses whitespace | `cleaned_text` passed to translation | Python regular expressions; no external model | `classifier_model.process_image()` |
| Gemini translation | Translates non-empty OCR text into English; preserves meaning, tone, URLs, numbers, OTPs, and currency per prompt | `translated_text` passed to scam prediction and rule-based explanation | Google Gen AI SDK; client is created lazily by `_get_gemini_client()` from `GEMINI_API_KEY`; model name defaults to `gemini-3.5-flash-lite` | `classifier_model.translate_message()` |
| FastEmbed embedding | Converts the submitted text or translated image text to a vector | NumPy `float32` vector normalized with scikit-learn | FastEmbed `TextEmbedding`; loaded by `_load_models()`; default model name is `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` | `classifier_model.generate_embedding()` |
| Saved scam classifier and label encoder | Classifies the normalized vector and calculates class probabilities | Predicted label, scam-class probability, and risk band | `joblib.load()` reads `model` and `encoder` from `scam_classifier.pkl` or `SCAM_MODEL_PATH`; prediction uses the estimator's `predict_proba()` and `predict()` | `classifier_model.predict_scam()` |
| Explanation rules | Adds transparent English-language pattern indicators to the model output | `reasoning` string and `signals` array | Local compiled regular expressions; no AI API | `app.services.scam_explanation.explain_prediction()` |

The serialized classifier is a scikit-learn `LogisticRegression` (with a `LabelEncoder`) trained with
scikit-learn 1.8.0; `requirements.txt` pins that version so unpickling is exact.

### Scam text workflow

```mermaid
flowchart LR
    A[JSON message] --> B[Strip surrounding whitespace]
    B --> C[FastEmbed vector]
    C --> D[Normalize vector]
    D --> E[Saved classifier and label encoder]
    E --> F[Probability-based risk band]
    B --> G[Rule-based signal checks]
    E --> H[Reasoning summary]
    F --> H
    G --> H
    H --> I[Scam JSON response]
```

### Scam image workflow

```mermaid
flowchart LR
    A[Multipart image upload] --> B[Type, signature, and size validation]
    B --> C[EasyOCR: English, Hindi, Marathi]
    C --> D[Join OCR text]
    D --> E[Remove timestamps and normalize whitespace]
    E --> F[Gemini translation to English]
    F --> G[FastEmbed vector]
    G --> H[Normalize vector]
    H --> I[Saved classifier and label encoder]
    I --> J[Probability-based risk band]
    F --> K[Rule-based signal checks]
    I --> L[Reasoning summary]
    J --> L
    K --> L
    L --> M[Image JSON response]
```

### Deal-finder workflow (non-AI)

```mermaid
flowchart LR
    A[Product, found price, budget, optional URL] --> B[Rule-based brand/model/category parsing]
    B --> C[Build search queries]
    C --> D[Search providers discover URLs]
    D --> E[Retailer allowlist, robots, URL and relevance filters]
    E --> F[Fetch retailer pages]
    F --> G[JSON-LD, metadata, embedded JSON extraction]
    G --> H[INR, availability, title/model and price checks]
    H --> I[Verified cheaper listings]
    H --> J[Could not verify diagnostics]
    J --> K[Filter blocked/no-price product URLs]
    K --> L[Suggested websites for manual exploration]
    I --> M[Deal API response]
    L --> M
```

## 4. API Documentation

The local API base URL is `http://127.0.0.1:8000`. FastAPI provides Swagger UI
at `/docs` and OpenAPI JSON at `/openapi.json`. The deal route has no declared
Pydantic response model, so its response fields below are documented from the
route's actual response dictionary.

### `GET /`

Redirects the browser to `/docs`.

- Success: `307 Temporary Redirect`, `Location: /docs`.
- The root redirect is excluded from the generated OpenAPI schema.

### `GET /health`

Health check for the FastAPI process.

Response (`200`):

```json
{
  "status": "ok",
  "service": "arthsahayak-backend"
}
```

### `POST /api/scam/text`

Analyzes a text message. Request body is JSON:

```json
{
  "message": "Suspicious message text"
}
```

Response (`200`) fields:

| Field | Type | Meaning |
|---|---|---|
| `success` | boolean | Success indicator |
| `prediction` | string | Classifier label |
| `scam_probability` | number | Scam probability, percentage 0-100 |
| `risk` | string | One of the five risk bands |
| `reasoning` | string | Classifier summary, heuristic indicators, and caveats |
| `signals` | array of strings | Matched indicator labels |

Possible errors:

| Status | When |
|---:|---|
| `422` | Invalid request, blank message after trimming, or Pydantic field constraints fail |
| `503` | Model or prediction processing fails |

Error responses use FastAPI's `{"detail": "..."}` shape.

### `POST /api/scam/image`

Analyzes text in an image. Request is `multipart/form-data`, with the uploaded
file in the `file` field. Accepted images are JPEG, PNG, and WebP.

Response (`200`) fields:

| Field | Type | Meaning |
|---|---|---|
| `success` | boolean | Success indicator |
| `original_text` | string | OCR text before cleanup |
| `cleaned_text` | string | OCR text after timestamp/whitespace cleanup |
| `translated_text` | string | English translation used for classification |
| `prediction` | string | Classifier label |
| `scam_probability` | number | Scam probability, percentage 0-100 |
| `risk` | string | Risk band |
| `reasoning` | string | Explanation and caveats |
| `signals` | array of strings | Matched indicator labels |

Possible errors:

| Status | When |
|---:|---|
| `413` | File exceeds `MAX_IMAGE_BYTES` |
| `415` | Unsupported content type, invalid file signature, or invalid WebP signature |
| `422` | Empty upload, no OCR text, empty translation, or invalid request |
| `503` | OCR, translation, model, embedding, or other processing failure |

### `POST /api/deals/search`

Searches supported retailers for price-verified listings. Request body is JSON:

```json
{
  "product": "Sony WH-CH720N headphones",
  "found_price": 7990,
  "budget": 6500,
  "product_url": null
}
```

Request validation:

| Field | Type | Constraints |
|---|---|---|
| `product` | string | 2-200 characters |
| `found_price` | number | Greater than 0 and at most 10,000,000 |
| `budget` | number | Greater than 0 and at most 10,000,000 |
| `product_url` | HTTP URL or null | Optional |

Response fields:

| Field | Type | Meaning |
|---|---|---|
| `success` | boolean | Success indicator |
| `message` | string | “Better deals found!” or “No better deals found yet.” |
| `product_analysis` | object | Parsed product details and generated queries |
| `original_price` | number or null | Submitted found price |
| `budget` | number or null | Submitted budget |
| `deals` | array | Verified listings cheaper than the found price and within budget |
| `suggested_websites` | array | Eligible blocked/no-price product URLs for manual checking |
| `status` | string or null | Search outcome status |
| `verified_at` | ISO timestamp or null | Time the search results were assembled |
| `cache` | object | Search and page cache information |
| `diagnostics` | object | Counts, search warnings, and raw `could_not_check` items |

Each `suggested_websites` item has exactly these public fields:

```json
{
  "store": "Retailer name from diagnostics",
  "url": "Original valid retailer product listing URL",
  "reason": "User-facing explanation for blocked or missing-price verification"
}
```

The array is empty when there are no eligible entries. It is not a list of
verified or discounted deals.

Deal response example (illustrative shape):

```json
{
  "success": true,
  "message": "No better deals found yet.",
  "product_analysis": {
    "product_name": "Sony WH-CH720N headphones",
    "brand": "Sony",
    "model": "WH-CH720N",
    "category": "headphones",
    "specifications": [],
    "variant": null,
    "search_queries": [],
    "user_product_url": null
  },
  "original_price": 7990,
  "budget": 6500,
  "deals": [],
  "suggested_websites": [],
  "status": "no_verifiable_listings",
  "verified_at": "ISO-8601 timestamp",
  "cache": {
    "search_queries_from_cache": 0,
    "pages_from_cache": 0,
    "enabled": true
  },
  "diagnostics": {
    "discovered_pages": 0,
    "checked_pages": 0,
    "rejected_pages": 0,
    "search_warnings": [],
    "could_not_check": []
  }
}
```

Possible errors:

| Status | When |
|---:|---|
| `422` | Pydantic validation fails or deal-service input validation raises `ValueError` |
| `503` | Search or response processing fails |

### Framework endpoints and CORS preflight

FastAPI also serves `/docs`, `/openapi.json`, and `/redoc` (if enabled by
FastAPI's defaults). CORS middleware handles browser preflight requests for
configured origins. It allows `GET`, `POST`, and `OPTIONS`; allowed request
headers are `Content-Type` and `Authorization`. Credentials are disabled.

## 5. Screenshots of Implementation

No screenshots have been fabricated or captured for this handoff. The
`screenshots/` directory is created for the teammate to add real evidence. Each
image below is a placeholder path; capture the described view and save it under
that name.

1. **Backend folder structure in VS Code** — show the project tree with `app/`,
   `tests/`, `classifier_model.py`, and `model2.py`.

   ![Backend folder structure in VS Code](screenshots/backend-folder-structure.png)

2. **FastAPI server running** — show the actual local Uvicorn process after it
   starts, including the listening address.

   ![FastAPI server running](screenshots/fastapi-server-running.png)

3. **Swagger UI endpoints** — show `/docs` with the available scam, deal, and
   health routes.

   ![Swagger UI endpoints](screenshots/swagger-endpoints.png)

4. **Scam text test** — show a real request and API response from Swagger UI or
   another API client. Do not expose credentials or private messages.

   ![Scam text detection test](screenshots/scam-text-test.png)

5. **Scam image OCR test** — show an image upload and the returned OCR,
   cleaned, and translated text fields. Use a safe demo image.

   ![Scam image OCR test](screenshots/scam-image-ocr-test.png)

6. **Risk classification result** — show the returned risk, probability,
   reasoning, and signals.

   ![Risk classification result](screenshots/risk-classification-result.png)

7. **Product deal extraction test** — show a real deal-search request and the
   returned product analysis/deals or diagnostic result.

   ![Product deal extraction test](screenshots/product-deal-extraction-test.png)

8. **Suggested websites output** — show a response containing a blocked or
   no-price manual suggestion. Ensure it is visibly distinguished from verified
   deals.

   ![Suggested websites output](screenshots/suggested-websites-output.png)

9. **Automated test suite results** — capture the actual terminal output from
   running `pytest -q` or `pytest -v`.

   ![Automated test suite results](screenshots/automated-test-results.png)

## 6. Testing and Validation

### Commands

Run the complete test suite from the backend root:

```powershell
pytest -q
```

For verbose test names:

```powershell
pytest -v
```

### Coverage in the current suite

The tests cover:

- Root redirect to `/docs` and health response.
- Scam text success response and blank-message validation.
- Scam image route response shape using a mocked image-processing service.
- Deal search response fields and empty `suggested_websites`.
- Inclusion of blocked/no-price product URLs, de-duplication, invalid/search/
  non-product URL exclusion, and unchanged diagnostics.
- Deal request validation.
- Rule-based signals and the warning that a `LEGIT` result is not a safety
  guarantee.

The API tests mock model and deal-search work where necessary. They do not prove
that live retailer pages, OCR downloads, Gemini, or deployed frontend CORS work.
Manual smoke tests are still required for those integrations.

### Verified test result

During preparation of this document, the complete suite was run with:

```text
pytest -q
10 passed in 0.70s
```

The test command ran under Python 3.13.17 in the current workspace.

### Known test and runtime limitations

- Test fixtures mock `process_image`; the test suite does not validate OCR
  quality, model artifact compatibility, or live Gemini translation.
- Retailer search and page extraction are external, best-effort operations and
  are not exercised as live tests.
- EasyOCR, FastEmbed, and the classifier can use significant memory and may
  download model assets when first initialized.
- A missing or unreadable classifier artifact or missing Gemini key causes the
  corresponding analysis request to fail; model/service errors are returned as
  503 rather than silently treated as a successful prediction.

## 7. Deployment and Frontend Handoff

### Local setup (Windows PowerShell)

The project README recommends starting with Python 3.11 or 3.12 and validating
the ML dependency wheels for the target runtime. The current test run was on
Python 3.13.17; that is a test-environment fact, not a deployment certification.

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
```

Configure `.env` at the backend project root, then start:

```powershell
uvicorn app.main:app --reload
```

Open `http://127.0.0.1:8000/docs` to inspect and manually exercise the API.

### Environment variables

`app/config.py` and `classifier_model.py` call `load_dotenv()`. Environment
variables already set by the host take precedence under python-dotenv's default
behavior. Set deployment values in the backend host's secret/environment
configuration rather than in the frontend.

| Variable | Purpose | Default / notes |
|---|---|---|
| `GEMINI_API_KEY` | Authenticates image-text translation through Google Gen AI | Required for the current non-empty image processing flow |
| `SCAM_MODEL_PATH` | Path to the serialized classifier and encoder artifact | Defaults to `scam_classifier.pkl` beside `classifier_model.py` |
| `EMBEDDING_MODEL` | FastEmbed model used for text vectors | `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` |
| `GEMINI_MODEL` | Google Gen AI translation model name | `gemini-3.5-flash-lite` |
| `USE_GPU` | EasyOCR GPU toggle | Defaults to `false`; values `1`, `true`, and `yes` enable it |
| `FRONTEND_ORIGINS` | Comma-separated CORS origin allowlist | Defaults include the production Vercel origin and localhost development origins |
| `MAX_IMAGE_BYTES` | Maximum accepted uploaded image size | `5242880` bytes (5 MiB) |
| `UPLOAD_DIR` | Temporary image directory | Defaults to `arthsahayak_uploads` under the system temp directory |

The local `.env` is ignored by `.gitignore`. Keep credentials out of source
control, screenshots, logs, frontend bundles, and this document. Before sharing
the repository, ensure `.env.example` contains placeholders only and no live
credential values.

### Vercel frontend and CORS

1. Configure the Vercel frontend variable `NEXT_PUBLIC_API_URL` to the backend
   origin, for example `https://<your-backend-host>`. For local frontend work,
   use `http://127.0.0.1:8000`.
2. Configure backend `FRONTEND_ORIGINS` to the exact frontend origin, including
   scheme and host, with no route path. Add localhost origins only for
   development.
3. Keep `GEMINI_API_KEY` and other backend secrets exclusively on the backend.
4. Deploy this project as a Python ASGI service, not as a Vercel static
   frontend function.

The allowed origins, methods, and headers are set in `app/main.py`. CORS is not
authentication; the current API does not implement user authentication.

### Frontend request examples

Scam text:

```javascript
const apiBase = process.env.NEXT_PUBLIC_API_URL;

const response = await fetch(`${apiBase}/api/scam/text`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ message })
});

const result = await response.json();
```

Scam screenshot:

```javascript
const form = new FormData();
form.append("file", file);

const response = await fetch(`${apiBase}/api/scam/image`, {
  method: "POST",
  body: form
});

const result = await response.json();
```

Do not manually set the multipart `Content-Type` header; the browser adds its
boundary. Deal search:

```javascript
const response = await fetch(`${apiBase}/api/deals/search`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    product: "Sony WH-CH720N headphones",
    found_price: 7990,
    budget: 6500,
    product_url: null
  })
});

const result = await response.json();
```

### Frontend integration contract

The following TypeScript types reflect current Pydantic scam schemas and the
actual deal-route return dictionary. Deal success responses are assembled as a
dictionary rather than constrained by a response model.

```typescript
type ScamPrediction = {
  success: boolean;
  prediction: string;
  scam_probability: number; // percent, 0-100
  risk: "VERY LOW" | "LOW" | "MODERATE" | "HIGH" | "VERY HIGH";
  reasoning: string;
  signals: string[];
};

type ScamImageResult = ScamPrediction & {
  original_text: string;
  cleaned_text: string;
  translated_text: string;
};

type SuggestedWebsite = {
  store: string;
  url: string;
  reason: string;
};

type DealSearchRequest = {
  product: string;
  found_price: number;
  budget: number;
  product_url?: string | null;
};

type ProductAnalysis = {
  product_name: string;
  brand: string | null;
  model: string | null;
  category: string | null;
  specifications: string[];
  variant: string | null;
  search_queries: string[];
  user_product_url: string | null;
};

type DealListing = {
  name: string;
  price: number;
  currency: string;
  url: string;
  store: string;
  seller: string | null;
  variant: string | null;
  availability: string;
  availability_confirmed: boolean;
  price_source: string;
  checked_at: string;
  savings_vs_found_price: number;
  from_cache: boolean;
  cache_age_seconds: number | null;
  verdict: "cheaper_and_within_budget";
};

type CouldNotCheck = {
  url: string;
  store: string;
  reason: string;
  code: string;
  category: "could_not_check";
};

type DealSearchResponse = {
  success: boolean;
  message: string;
  product_analysis: ProductAnalysis;
  original_price: number | null;
  budget: number | null;
  deals: DealListing[];
  suggested_websites: SuggestedWebsite[];
  status:
    | "verified_deals"
    | "no_cheaper_verified_listings"
    | "no_listings_discovered"
    | "no_verifiable_listings"
    | null;
  verified_at: string | null;
  cache: {
    search_queries_from_cache: number;
    pages_from_cache: number;
    enabled: boolean;
  };
  diagnostics: {
    discovered_pages: number;
    checked_pages: number;
    rejected_pages: number;
    search_warnings: Array<Record<string, string>>;
    could_not_check: CouldNotCheck[];
  };
};
```

Display `risk`, `reasoning`, and `signals` together. Signals are heuristic
indicators and should not be shown as proof. Display `suggested_websites`
separately from `deals`, label each as requiring manual checking, and use the
provided `reason`. Do not describe suggestions as cheaper, verified, or
available. Render retailer links safely as external links.

## 8. Security and Limitations

### Secrets and API keys

- `GEMINI_API_KEY` is consumed only by the backend translation client.
- Do not put backend API keys in `NEXT_PUBLIC_*` variables, client-side code,
  screenshots, or shared documentation.
- `.env` is excluded by `.gitignore`; deployment should use the hosting
  provider's secret manager.
- Ensure `.env.example` has placeholder values only before publishing or sharing
  the repository.

### Upload handling

- The image route accepts only JPEG, PNG, and WebP MIME types and checks
  signatures; WebP receives an additional `WEBP` marker check.
- Upload size is limited (5 MiB by default).
- The temporary file is removed after processing, including error paths.
- Uploaded images and OCR text are sent through local OCR and, for translation,
  the configured external Google Gen AI service. Do not upload sensitive
  information unless the application's data-handling policy allows it.

### CORS and service exposure

- CORS allows only configured origins, with a default allowlist for the known
  frontend and local development.
- CORS does not authenticate callers. Authentication and hosting-level request
  rate limits are not implemented in the inspected API routes.
- The API logs detailed server-side exceptions for scam routes, while returning
  generic error text to clients. Deal errors are also returned as generic 503
  responses.

### Retailer verification limitations

- Retailer access is best-effort. The code respects robots exclusions and does
  not bypass anti-bot or CAPTCHA behavior; HTTP 403/429 and challenge pages may
  prevent verification.
- Search results discover candidate URLs only. They are not evidence of price.
- Only supported retailer domains and extractable INR price data are considered.
- A parsed price can change or differ at checkout; the API does not guarantee
  stock, shipping, coupons, seller terms, or continued availability.
- `suggested_websites` entries are explicitly unverified manual exploration
  links, not deals.
- Deal caches are local to the service process and are not shared across
  multiple workers.

### Model and explanation limitations

- Image predictions depend on OCR quality and an external translation call.
- Text submissions are embedded directly; text requests are not translated by
  the image-only translation stage.
- Rule-based signals are English pattern checks and may miss or misinterpret
  messages.
- The model does not provide token-level feature attribution; explanations do
  not claim that a particular word caused a prediction.
- `LEGIT` is not a safety guarantee.

## 9. Final Handoff Summary

### Completed backend features

- FastAPI application with Swagger UI, root redirect, and health check.
- Scam text classification with probability-based risk bands and
  rule-assisted explanations.
- Scam image upload, OCR, timestamp cleanup, English translation, classification,
  and explanation.
- Conventional retailer discovery, structured product-price extraction,
  verification, matching, comparison, and caching.
- `suggested_websites` response field for eligible blocked/no-price product
  listings, while preserving diagnostics.
- CORS configuration and dotenv-backed environment settings.

### AI/ML components implemented

- EasyOCR for image text extraction.
- FastEmbed for scam-text embeddings.
- A saved scikit-learn-compatible scam classifier and label encoder loaded with
  joblib.
- Google Gen AI translation for the image pipeline.
- Local rule-based scam indicators and reasoning text.
- No AI model in the deal finder.

### API endpoints

- `GET /` — redirects to Swagger UI.
- `GET /health` — health response.
- `POST /api/scam/text` — text analysis.
- `POST /api/scam/image` — image OCR and analysis.
- `POST /api/deals/search` — retailer deal search and manual suggestions.
- FastAPI docs: `/docs`; OpenAPI JSON: `/openapi.json`.

### Tests actually passed

The complete current test suite passed: **10 tests** (`pytest -q`, Python
3.13.17). These tests use mocks for model/deal integrations; live retailer,
OCR, Gemini, and hosted CORS flows still need manual verification.

### Remaining handoff tasks

- Capture the nine real screenshots listed above and add them under
  `screenshots/`.
- Configure the classifier artifact and `GEMINI_API_KEY` securely in the
  deployment environment.
- Confirm EasyOCR/FastEmbed dependencies and resource requirements on the
  selected host.
- Run live manual tests for OCR/Gemini and retailer discovery.
- Set Vercel `NEXT_PUBLIC_API_URL` and backend `FRONTEND_ORIGINS` to the correct
  deployment origins.
- Ensure no credential values remain in files intended for repository sharing.

### Frontend teammate notes

- Use the exact field names in the integration contract.
- `scam_probability` is a percentage, not a 0-1 fraction.
- Treat explanations/signals as guidance, not proof or token-level
  explanations.
- Render `deals` and `suggested_websites` separately; only `deals` contains
  automatically verified cheaper listings.
- For image upload, send multipart field `file` and let the browser set the
  multipart boundary.
- Handle `422`, `413`, `415`, and `503` responses and show a useful retry or
  validation message to the user.

## 10. Frontend adapter (`/analyze`, `/before-you-buy`)

Added 13 Dec 2026 so the Next.js app can use this API unchanged (`frontend/lib/api.ts` is the contract).
Code: `app/api/adapter_routes.py`, `app/schemas/adapter.py`, `app/services/{analyze,red_flags,domain_age,catalog}.py`,
data in `data/`, tests in `tests/test_adapter.py`.

- **`POST /analyze`** `{text?, image_b64?, lang}`: a screenshot (raw base64 or data URL; size and file signature checked) goes through
  the existing OCR + translation pipeline and the translated text is then scored like pasted text. The score fuses the calibrated
  classifier probability, the red-flag rule score (noisy-OR) and a young-domain bump. `flags` carry exact UTF-16 character offsets,
  sorted and non-overlapping, with English or Hinglish reasons (`lang`). `mode` is `full`, or `rules_only` when the classifier cannot load.
- **`POST /before-you-buy`**: category and cheaper picks come from the curated catalogue in `data/`; with `LIVE_DEALS=true` verified
  listings from `deal_service` (8 s limit, any failure ignored) are put first.
- **Screenshots:** by default Gemini (vision) reads and translates the picture (`app/services/vision_reader.py`; primary
  `GEMINI_MODEL`, fallback `LLM_FALLBACK_MODEL` on 429/5xx). `OCR_ENGINE=easyocr` switches back to the original EasyOCR pipeline
  (`requirements-ocr.txt`, about 1 GB more RAM).
- **Startup:** the embedding model and classifier are loaded in a background thread (`scam_service.warm_up`), so the first scam
  check is not slow.
- **Memory (fits Render free, 512 MB):** peak 265 MB measured under a 512 MB cgroup with 10% of a CPU, 30 concurrent requests and a
  screenshot, no OOM kills. How: the ONNX weights are memory-mapped (`app/model_store.py`, `app/embedder.py`: 330 MB -> 110 MB), the
  vocabulary is loaded by SentencePiece instead of the Hugging Face tokenizer (290 MB -> 55 MB), PyTorch/EasyOCR/FastEmbed are not
  installed, and the model is downloaded once at build time (`scripts/fetch_models.py`). The embeddings are identical to the original
  FastEmbed pipeline on 125 test texts; token ids match the Hugging Face tokenizer except 4 rare tie-breaks in 4,564 strings, and the
  evaluation numbers are unchanged.
- **Evaluation:** `python scripts/calibrate_fusion.py` (see the root README for the numbers and their limits).
- **Extra env vars:** `FRONTEND_ORIGIN_REGEX` (optional CORS regex), `WHOIS_LIVE`, `LIVE_DEALS`, `LIVE_DEALS_TIMEOUT_S`, `OCR_ENGINE`, `EMBEDDING_MODEL_DIR`, `VISION_TIMEOUT_S`; see `.env.example`.

## 11. Semi-final additions (17 Dec 2026)

Code: `app/services/{product_reader,spend_parser,speech_reader,breaker}.py`, `price_intel.discount_check`, routes in `app/api/adapter_routes.py`, models in `app/schemas/adapter.py`,
tests in `tests/test_new_features.py`, `test_semifinal_extras.py`, `test_speech.py`, `test_breaker.py`, `test_breaker_features.py`.

- **`POST /read-product`** `{image_b64}` (PNG, JPEG or WebP, up to 5 MB; same checks as `/analyze`) -> `{name, price, mrp, store}`. Gemini vision (`GEMINI_MODEL`, then `LLM_FALLBACK_MODEL`) is told the picture is untrusted
  and must answer one JSON object; the reply is validated (links stripped, prices 10 to 1,000,000 kept, an MRP at or below the price dropped, store from a fixed list). 422 when the picture is not a product,
  503 ("type the product and price instead") when Gemini is unavailable.
- **`POST /parse-spends`** `{text, today?}` -> `{entries[], unparsed[]}`. Rules first (amount words in English, Roman Hindi and Devanagari; kal/parso; bank debit and credit SMS; keyword categories); only pieces with no
  readable amount go to Gemini (`DIARY_AI=false` turns that off), as untrusted data, JSON only, every field validated. `source` tells which read each entry.
- **`POST /before-you-buy`** also accepts `mrp` and returns `discount_check` (`inflated`, `real`, `fair` or `unknown`, with `claimed_pct`, `real_pct` against the usual price, `typical` and its `source`) and `next_sale`
  (also when no price history exists). The scripted Priya demo (`demo: true`) ignores `mrp` and stays on the offline catalogue.
- **`POST /transcribe`** `{audio_b64}` (WAV, MP3, OGG or FLAC by its real signature, up to `MAX_AUDIO_BYTES`, default 2 MB) -> `{text}`. Gemini (audio in; primary then fallback model) hears English, Hindi or Hinglish with no language setting and returns a one-line transcript with amounts as digits and items kept (Hindi in Roman letters); the audio is untrusted (transcribe only). A WAV whose peak is below `SPEECH_SILENCE_PEAK` (about -40 dBFS) is answered 422 without calling Gemini, because a model asked to transcribe silence invents a plausible line. 422 silence or a bad recording, 413 too long, 415 unsupported, 503 when Gemini is unavailable. The browser converts its recording to 16 kHz mono WAV first.
- **Circuit breaker** (`app/services/breaker.py`): one breaker each for the Buy AI, the screenshot reader, the voice reader and the diary leftovers. Two failures in a row open it for 45 s (`GEMINI_BREAKER_FAILS`,
  `GEMINI_BREAKER_COOLDOWN_S`): the Buy route answers offline at once, the reader answers 503 at once, the diary hands the leftover back to the student. A "not a product" answer counts as success.
- **Tests:** 195 pass in CI (3 skip without the ML stack; 197 pass with it). Gemini is faked everywhere; `tests/conftest.py` resets the breakers between tests.
