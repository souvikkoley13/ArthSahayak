import { describe, expect, it } from "vitest";
import { AnalyzeResponseSchema, BuyResponseSchema, ParseSpendsSchema, ProductReadSchema } from "@/lib/api";

/* The zod schemas are the frontend's side of the API contract. These pin the new semi-final fields AND prove an older
   API (without them) still parses, so a deploy order mix-up cannot blank the page. */

const baseBuy = { picks: [], perks: [], nudge: "₹4,000 = 25 canteen lunches", saving: 0 };

describe("Before you buy response", () => {
  it("parses the old shape with none of the new fields", () => {
    expect(BuyResponseSchema.safeParse(baseBuy).success).toBe(true);
  });

  it("parses the discount check and the next sale", () => {
    const r = BuyResponseSchema.safeParse({
      ...baseBuy,
      discount_check: {
        verdict: "inflated", headline: "Fake discount", detail: "…", claimed_pct: 60, real_pct: 0, mrp: 4490, typical: 1800, source: "reference",
      },
      next_sale: { name: "Year-end sales", in_days: 4, on_now: false },
    });
    expect(r.success).toBe(true);
  });

  it("accepts an unknown-product discount check (no usual price) and nulls", () => {
    const r = BuyResponseSchema.safeParse({
      ...baseBuy,
      discount_check: { verdict: "unknown", headline: "h", detail: "d", claimed_pct: 67, real_pct: null, mrp: 9000, typical: null, source: null },
      next_sale: null,
    });
    expect(r.success).toBe(true);
  });

  it("rejects a verdict it does not know, so a changed backend fails loudly in tests, not silently on screen", () => {
    const r = BuyResponseSchema.safeParse({ ...baseBuy, discount_check: { verdict: "maybe", headline: "", detail: "", claimed_pct: 1, mrp: 1 } });
    expect(r.success).toBe(false);
  });
});

describe("screenshot reader and diary parser responses", () => {
  it("ProductRead: name, nullable price and MRP, a known store", () => {
    expect(ProductReadSchema.safeParse({ name: "boAt Airdopes 141", price: 1299, mrp: 4490, store: "amazon" }).success).toBe(true);
    expect(ProductReadSchema.safeParse({ name: "Pen", price: null, mrp: null, store: "other" }).success).toBe(true);
    expect(ProductReadSchema.safeParse({ name: "Pen", price: 5, mrp: null, store: "ebay" }).success).toBe(false);
  });

  it("ParseSpends: entries with a category from the list and a source", () => {
    const entry = { item: "chai", amount: 20, category: "food", date: "2026-12-16", kind: "spend", source: "rule" };
    expect(ParseSpendsSchema.safeParse({ entries: [entry], unparsed: ["canteen thali"] }).success).toBe(true);
    expect(ParseSpendsSchema.safeParse({ entries: [{ ...entry, category: "spaceships" }], unparsed: [] }).success).toBe(false);
  });
});

describe("analyze response (unchanged)", () => {
  it("still parses a minimal valid answer", () => {
    const r = AnalyzeResponseSchema.safeParse({
      score: 94, band: "scam", text: "t", flags: [], domains: [], explanation: "e", alternatives: [],
      signals: { llm: null, rules: 10, domain: null, model: 80 }, mode: "full",
    });
    expect(r.success).toBe(true);
  });
});
