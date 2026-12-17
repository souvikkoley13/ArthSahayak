import { z } from "zod";

/* Public address of the deployed API (not a secret). It is the fallback for production builds, so the site works even when
   NEXT_PUBLIC_API_URL is not set on the host; set that variable to point somewhere else. In development it is localhost. */
const PRODUCTION_API = "https://arthsahayak-api.onrender.com";
const API_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? (process.env.NODE_ENV === "production" ? PRODUCTION_API : "http://localhost:8000")
).replace(/\/+$/, "");

/* ---------- Schemas ---------- */

export const FlagSchema = z.object({
  start: z.number(),
  end: z.number(),
  type: z.string(),
  reason: z.string(),
  source: z.enum(["llm", "rule"]),
});

export const AnalyzeResponseSchema = z.object({
  score: z.number().min(0).max(100),
  band: z.enum(["safe", "caution", "scam"]),
  text: z.string(),
  flags: z.array(FlagSchema),
  domains: z.array(z.object({ host: z.string(), age_days: z.number().nullable() })),
  explanation: z.string(),
  alternatives: z.array(
    z.object({
      title: z.string(),
      pay: z.string(),
      url: z.string(),
      why: z.string(),
    }),
  ),
  signals: z.object({
    llm: z.number().nullable(),
    rules: z.number(),
    domain: z.number().nullable(),
    model: z.number().nullable().optional(),
  }),
  mode: z.enum(["full", "rules_only", "mock", "cached"]),
});

export const BuyResponseSchema = z.object({
  picks: z.array(
    z.object({
      name: z.string(),
      price: z.number(),
      why: z.string(),
      url: z.string(),
      source: z.enum(["live", "ai", "catalogue"]).nullish(),
      approx: z.boolean().optional(),
    }),
  ),
  perks: z.array(z.string()),
  nudge: z.string(),
  saving: z.number(),
  /* Newer fields are optional so an older API still parses. */
  anchor_price: z.number().nullish(),
  /* "70% off" reality check: only present when the page showed an MRP (read from a screenshot). */
  discount_check: z
    .object({
      verdict: z.enum(["inflated", "real", "fair", "unknown"]),
      headline: z.string(),
      detail: z.string(),
      claimed_pct: z.number(),
      real_pct: z.number().nullish(),
      mrp: z.number(),
      typical: z.number().nullish(),
      source: z.enum(["reference", "ai"]).nullish(),
    })
    .nullish(),
  next_sale: z.object({ name: z.string(), in_days: z.number(), on_now: z.boolean() }).nullish(),
  price_check: z
    .object({
      verdict: z.enum(["robbery", "overpriced", "high", "fair", "good", "too_good"]),
      headline: z.string(),
      detail: z.string(),
      product: z.string(),
      typical: z.number(),
      low: z.number(),
      high: z.number(),
      ratio: z.number(),
      source: z.enum(["reference", "ai"]).optional(),
    })
    .nullish(),
  trend: z
    .object({
      direction: z.enum(["rising", "falling", "stable"]),
      change_30d: z.number(),
      change_90d: z.number(),
      points: z.array(z.object({ label: z.string(), price: z.number() })),
      lowest: z.object({ label: z.string(), price: z.number() }),
      basis: z.string(),
      next_sale: z.object({ name: z.string(), in_days: z.number(), on_now: z.boolean() }).nullish(),
    })
    .nullish(),
  advice: z
    .object({
      action: z.enum(["skip", "careful", "buy_now", "wait", "ok", "unknown"]),
      headline: z.string(),
      detail: z.string(),
    })
    .nullish(),
  stores: z
    .array(
      z.object({
        store: z.string(),
        url: z.string(),
        price: z.number().nullable(),
        kind: z.enum(["verified", "search"]),
        note: z.string(),
      }),
    )
    .optional(),
  same_item: z.object({ status: z.enum(["cheaper", "not_cheaper", "unknown"]), text: z.string() }).nullish(),
  budget_links: z.array(z.object({ store: z.string(), label: z.string(), url: z.string() })).optional(),
  understood: z
    .object({ name: z.string(), category: z.string().nullish(), source: z.enum(["ai", "reference", "typed"]) })
    .nullish(),
  ai_note: z.string().nullish(),
});

const ErrorBodySchema = z.object({
  detail: z.union([
    z.string(),
    z.array(z.object({ msg: z.string().optional() }).passthrough()),
  ]),
});

/* ---------- Types ---------- */

export type Flag = z.infer<typeof FlagSchema>;
export type AnalyzeResponse = z.infer<typeof AnalyzeResponseSchema>;
export type BuyResponse = z.infer<typeof BuyResponseSchema>;
export type Band = AnalyzeResponse["band"];
export type Lang = "en" | "hinglish";

export interface AnalyzeRequest {
  text?: string;
  image_b64?: string;
  lang: Lang;
}

export interface BuyRequest {
  product: string;
  price: number;
  budget?: number;
  /** The struck-through MRP a product page showed (read from a screenshot): checked against the usual price. */
  mrp?: number;
  /** The scripted Priya demo: the API answers from its offline catalogue so the story's numbers never change. */
  demo?: boolean;
}

/* ---------- Errors ---------- */

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/* ---------- Transport ---------- */

async function post<T>(
  path: string,
  body: unknown,
  schema: z.ZodType<T>,
  timeoutMs: number,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new ApiError("This is taking too long. Please try again in a moment.");
    }
    throw new ApiError("Can't reach the server. Check your connection and try again.");
  } finally {
    clearTimeout(timer);
  }

  let payload: unknown = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }

  if (!res.ok) {
    const parsed = ErrorBodySchema.safeParse(payload);
    let message = `Something went wrong (error ${res.status}).`;
    if (parsed.success) {
      const d = parsed.data.detail;
      message =
        typeof d === "string"
          ? d
          : d
              .map((e) => e.msg)
              .filter(Boolean)
              .join("; ") || message;
    }
    throw new ApiError(message, res.status);
  }

  const result = schema.safeParse(payload);
  if (!result.success) {
    throw new ApiError("The server sent an unexpected response. Please try again.", res.status);
  }
  return result.data;
}

/* ---------- Endpoints ---------- */

export function analyze(req: AnalyzeRequest): Promise<AnalyzeResponse> {
  return post("/analyze", req, AnalyzeResponseSchema, 35_000);
}

export function beforeYouBuy(req: BuyRequest): Promise<BuyResponse> {
  return post("/before-you-buy", req, BuyResponseSchema, 30_000); // Gemini + a possible free-tier wake-up
}

/** Fire-and-forget request that wakes a sleeping free-tier API while the visitor is still reading the page. */
export function warmUp(): void {
  if (typeof window === "undefined") return;
  fetch(`${API_URL}/health`, { mode: "no-cors", cache: "no-store" }).catch(() => {});
}

/* ---------- Semi-final features: screenshot reader and money diary ---------- */

export const ProductReadSchema = z.object({
  name: z.string(),
  price: z.number().nullable(),
  mrp: z.number().nullable(),
  store: z.enum(["amazon", "flipkart", "myntra", "meesho", "ajio", "croma", "nykaa", "other"]),
});
export type ProductRead = z.infer<typeof ProductReadSchema>;

export const SpendEntrySchema = z.object({
  item: z.string(),
  amount: z.number(),
  category: z.enum(["food", "travel", "study", "phone", "fun", "shopping", "rent", "health", "other"]),
  date: z.string(), // YYYY-MM-DD
  kind: z.enum(["spend", "income"]),
  source: z.enum(["rule", "ai"]),
});
export type SpendEntry = z.infer<typeof SpendEntrySchema>;
export type SpendCategory = SpendEntry["category"];

export const ParseSpendsSchema = z.object({
  entries: z.array(SpendEntrySchema),
  unparsed: z.array(z.string()),
});
export type ParseSpendsResponse = z.infer<typeof ParseSpendsSchema>;

export const TranscribeSchema = z.object({ text: z.string() });
export type Transcript = z.infer<typeof TranscribeSchema>;

/** Voice typing: a short 16 kHz WAV voice note (base64) -> text. Gemini hears English, Hindi or Hinglish, no setting needed. */
export function transcribe(audio_b64: string): Promise<Transcript> {
  return post("/transcribe", { audio_b64 }, TranscribeSchema, 30_000);
}

/** Reads the product name and price from a shopping-app screenshot (Gemini vision). */
export function readProduct(image_b64: string): Promise<ProductRead> {
  return post("/read-product", { image_b64 }, ProductReadSchema, 25_000);
}

/** Turns "chai 20, auto 60, kal recharge 299" into diary entries. Rules first, AI only for leftovers. */
export function parseSpends(text: string, today: string): Promise<ParseSpendsResponse> {
  return post("/parse-spends", { text, today }, ParseSpendsSchema, 20_000);
}
