import { describe, expect, it } from "vitest";
import { BuyResponseSchema, ParseSpendsSchema, ProductReadSchema } from "@/lib/api";

/* A real contract test: send real requests to a running API and parse the answers with the same zod schemas the app uses.
   Skipped unless you point it at an API, so CI (which has none) stays green:

     cd arthsahayak_backend && uvicorn app.main:app --port 8000        # in one terminal
     cd frontend && LIVE_API=http://localhost:8000 npm test            # in another
     LIVE_API=https://arthsahayak-api.onrender.com npm test            # or the deployed one

   Add LIVE_VISION=1 to also read the sample product screenshot (one real Gemini call). */

const API = process.env.LIVE_API?.replace(/\/+$/, "");
const live = describe.skipIf(!API);

async function post(path: string, body: unknown) {
  const res = await fetch(`${API}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: res.status, json: (await res.json()) as unknown };
}

live("live API contract", () => {
  it("/parse-spends parses English and Hindi lines", async () => {
    const cases: [string, number[]][] = [
      ["chai 20, samosa 30, kal recharge 299", [20, 30, 299]],
      ["चाय 20, ऑटो 60, कल रिचार्ज 299", [20, 60, 299]],
    ];
    for (const [text, amounts] of cases) {
      const { status, json } = await post("/parse-spends", { text, today: "2026-12-16" });
      expect(status).toBe(200);
      const parsed = ParseSpendsSchema.parse(json);
      expect(parsed.entries.map((e) => e.amount)).toEqual(amounts);
      expect(parsed.entries.every((e) => e.source === "rule")).toBe(true);
      expect(parsed.entries[2].date).toBe("2026-12-15"); // "kal" = yesterday, in either script
    }
  });

  it("/before-you-buy answers a plain check and one with an MRP, and both parse", async () => {
    const plain = await post("/before-you-buy", { product: "boAt Airdopes 141", price: 1799, demo: true });
    expect(plain.status).toBe(200);
    expect(BuyResponseSchema.parse(plain.json).discount_check ?? null).toBeNull();

    const withMrp = await post("/before-you-buy", { product: "boAt Airdopes 141", price: 1799, mrp: 4490 });
    expect(withMrp.status).toBe(200);
    const parsed = BuyResponseSchema.parse(withMrp.json);
    expect(parsed.discount_check?.verdict).toBe("inflated");
    expect(parsed.next_sale).toBeTruthy();
  }, 40_000); // the API waits up to 13 s for Gemini before it answers from its offline catalogue

  it("the Priya demo still gives the story's numbers", async () => {
    const { json } = await post("/before-you-buy", { product: "boAt earbuds", price: 4000, budget: 1800, demo: true });
    const parsed = BuyResponseSchema.parse(json);
    expect(parsed.saving).toBe(2601);
    expect(parsed.picks[0].price).toBe(1399);
  });

  it("bad input is refused with a readable message, not a crash", async () => {
    const empty = await post("/parse-spends", { text: "   " });
    expect(empty.status).toBe(422);
    const noImage = await post("/read-product", { image_b64: "not an image at all" });
    expect([415, 422]).toContain(noImage.status);
    const noAudio = await post("/transcribe", { audio_b64: Buffer.from("this is text, not a voice note ".repeat(60)).toString("base64") });
    expect(noAudio.status).toBe(415); // the browser always sends WAV: anything else is refused before Gemini is asked
  });

  it.skipIf(!process.env.LIVE_VISION)("/read-product reads the sample product page", async () => {
    const { readFile } = await import("node:fs/promises");
    const png = await readFile(new URL("../public/samples/product-earbuds.png", import.meta.url));
    const { status, json } = await post("/read-product", { image_b64: png.toString("base64") });
    expect(status).toBe(200);
    const parsed = ProductReadSchema.parse(json);
    expect(parsed.price).toBe(1799);
    expect(parsed.mrp).toBe(4490);
  }, 60_000);
});
