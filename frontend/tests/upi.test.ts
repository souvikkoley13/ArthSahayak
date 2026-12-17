import { describe, expect, it } from "vitest";
import { checkUpi, classifyQr, parseUpi, type QrResult } from "@/lib/upi";

/* The three demo QRs (also the PNGs in public/samples and the sample buttons on /check?mode=qr). */
export const REFUND = "upi://pay?pa=refund.desk2041@axl&pn=Customer%20Care&am=4999&tn=Refund%20approved%20scan%20to%20receive&cu=INR";
export const OLX = "upi://pay?pa=9876543210@ybl&pn=Rahul&am=12000&tn=OLX%20payment%20receive&cu=INR";
export const CANTEEN = "upi://pay?pa=sharmacanteen@okaxis&pn=Sharma%20Canteen&mc=5812&cu=INR";

function upi(raw: string, opts = {}) {
  const r = classifyQr(raw, opts);
  if (r.kind !== "upi") throw new Error(`expected a UPI result, got ${r.kind}`);
  return r as Extract<QrResult, { kind: "upi" }>;
}
const types = (r: ReturnType<typeof upi>) => r.flags.map((f) => f.type).sort();

describe("parseUpi", () => {
  it("reads the fields, decodes %20 and %40, lower-cases the UPI ID", () => {
    expect(parseUpi(REFUND)).toEqual({
      scheme: "pay", pa: "refund.desk2041@axl", pn: "Customer Care", am: 4999,
      tn: "Refund approved scan to receive", mc: "", tr: "",
    });
    expect(parseUpi("upi://pay?pa=Shop%40OKaxis&pn=A")?.pa).toBe("shop@okaxis");
  });

  it("accepts any letter case in the scheme and the keys, and a comma in the amount", () => {
    const f = parseUpi("UPI://PAY?PA=a@ybl&AM=1,200.50");
    expect(f).toMatchObject({ scheme: "pay", pa: "a@ybl", am: 1200.5 });
  });

  it("knows mandate and collect links", () => {
    expect(parseUpi("upi://mandate?pa=a@ybl")?.scheme).toBe("mandate");
    expect(parseUpi("upi://collect?pa=a@ybl")?.scheme).toBe("collect");
  });

  it("ignores a zero or negative amount, and returns null for anything that is not a UPI link", () => {
    expect(parseUpi("upi://pay?pa=a@ybl&am=0")?.am).toBeNull();
    expect(parseUpi("upi://pay?pa=a@ybl&am=-5")?.am).toBeNull();
    expect(parseUpi("https://example.com")).toBeNull();
    expect(parseUpi("upi://paying?pa=a@ybl")).toBeNull();
  });
});

describe("the three demo QRs", () => {
  it('"scan to get refund" is a scam: pre-filled amount, bait note, official-sounding name, wrong payee', () => {
    const r = upi(REFUND, { claimed: "Amazon" });
    expect(types(r)).toEqual(["bait_note", "impersonation", "official_name", "personal_id", "preset_amount"]);
    expect(r.score).toBe(94);
    expect(r.band).toBe("scam");
    expect(r.headline).toBe("Don't scan this. It would take money from you.");
    expect(r.isShop).toBe(false);
  });

  it("without saying who sent it, it is still a scam", () => {
    expect(upi(REFUND).band).toBe("scam");
  });

  it("the OLX buyer who 'sends' money is a scam (score 80)", () => {
    const r = upi(OLX);
    expect(types(r)).toEqual(["bait_note", "personal_id", "preset_amount"]);
    expect(r.score).toBe(80);
    expect(r.band).toBe("scam");
  });

  it("a registered shop with no amount is safe, with no flags at all", () => {
    const r = upi(CANTEEN, { claimed: "Sharma Canteen" });
    expect(r.flags).toEqual([]);
    expect(r.score).toBe(0);
    expect(r.band).toBe("safe");
    expect(r.isShop).toBe(true);
    expect(r.headline).toBe("Looks like a normal payment QR.");
  });
});

describe("why do you have this QR? (intent)", () => {
  it("'to receive money' is red on any UPI QR, even a clean shop one: a QR can only take money", () => {
    const r = upi(CANTEEN, { intent: "receive" });
    expect(types(r)).toEqual(["receive_trap"]);
    expect(r.score).toBe(92);
    expect(r.band).toBe("scam");
    expect(r.headline).toBe("Don't scan this. A QR can only take money from you.");
  });

  it("a friend's QR with 'refund' in the note counts for less than the same QR from a stranger", () => {
    const raw = "upi://pay?pa=rahul@ybl&pn=Rahul&am=450&tn=refund%20for%20dinner";
    const friend = upi(raw, { intent: "friend" });
    const stranger = upi(raw);
    expect(friend.score).toBeLessThan(stranger.score);
    expect(friend.band).toBe("caution"); // still worth a look, never silently safe
    expect(types(friend)).not.toContain("personal_id"); // paying a person is expected for a friend
    expect(stranger.band).toBe("scam");
  });

  it("a plain friend QR with nothing odd is safe", () => {
    const r = upi("upi://pay?pa=rahul@oksbi&pn=Rahul", { intent: "friend" });
    expect(r.score).toBe(0);
    expect(r.band).toBe("safe");
  });

  it("'a shop' that pays a person's ID gets a gentle caution flag, not a scam verdict", () => {
    const r = upi("upi://pay?pa=chaiwala@paytm&pn=Ram%20Chai", { intent: "shop" });
    expect(types(r)).toEqual(["personal_for_shop"]);
    expect(r.band).toBe("safe");
  });
});

describe("other red flags", () => {
  it("an AutoPay mandate is flagged even when everything else looks clean", () => {
    const r = upi("upi://mandate?pa=sub@okaxis&pn=Streaming&mc=4899&am=299&recur=monthly");
    expect(types(r)).toContain("mandate");
    expect(r.band).toBe("scam");
    expect(r.headline).toBe("Don't scan this. It would set up repeat debits.");
  });

  it("a collect request is flagged", () => {
    const r = upi("upi://collect?pa=x@ybl&pn=Someone&am=10");
    expect(types(r)).toContain("collect");
    expect(r.band).toBe("scam");
    expect(r.headline).toBe("Don't approve this. It is a request for your money.");
  });

  it("a QR with no proper UPI ID is not a normal payment QR", () => {
    const r = upi("upi://pay?pn=Nobody&am=100");
    expect(types(r)).toContain("bad_qr");
  });

  it("a name that does not match who the sender claimed to be is flagged; a matching one is not", () => {
    expect(types(upi(CANTEEN, { claimed: "SBI" }))).toEqual(["impersonation"]);
    expect(types(upi(CANTEEN, { claimed: "sharma canteen" }))).toEqual([]);
    expect(types(upi(CANTEEN, { claimed: "x" }))).toEqual([]); // one letter is not a name
  });

  it("an unusual handle is a small flag, a known bank handle is not", () => {
    expect(types(upi("upi://pay?pa=a@weirdbank&pn=A&mc=1234"))).toEqual(["unknown_handle"]);
    expect(types(upi("upi://pay?pa=a@okhdfcbank&pn=A&mc=1234"))).toEqual([]);
  });

  it("a merchant QR with a bill amount is only a note, not an alarm", () => {
    const r = upi("upi://pay?pa=shop@okaxis&pn=Shop&mc=5411&am=240");
    expect(types(r)).toEqual(["preset_amount"]);
    expect(r.band).toBe("safe");
  });

  it("flags combine like the message check: more flags never lower the score", () => {
    const one = checkUpi(parseUpi("upi://pay?pa=a@ybl&pn=A&am=100") as NonNullable<ReturnType<typeof parseUpi>>);
    const two = checkUpi(parseUpi("upi://pay?pa=a@ybl&pn=A&am=100&tn=refund") as NonNullable<ReturnType<typeof parseUpi>>);
    expect(two.score).toBeGreaterThan(one.score);
    expect(two.score).toBeLessThanOrEqual(100);
  });
});

describe("QRs that are not payments", () => {
  it("a website QR is handed to the message check as a link", () => {
    expect(classifyQr("  https://bit.ly/abc  ")).toEqual({ kind: "link", url: "https://bit.ly/abc" });
  });

  it("anything else is just text, and a huge one is cut", () => {
    expect(classifyQr("WIFI:S:home;P:secret;;")).toEqual({ kind: "text", text: "WIFI:S:home;P:secret;;" });
    const long = classifyQr("x".repeat(5000));
    expect(long.kind === "text" && long.text.length).toBe(2000);
  });
});
