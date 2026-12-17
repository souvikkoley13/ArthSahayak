/* UPI QR check: what does scanning this QR really do? Runs entirely in the browser; nothing is sent anywhere.

   A UPI payment QR holds a link like upi://pay?pa=rahul@ybl&pn=Rahul%20Kumar&am=2000&tn=Refund
     pa = UPI ID that gets the money   pn = name shown in the app   am = amount already filled in
     tn = note                         mc = merchant category code (registered shops have one, people don't)
   The one fact every result repeats: scanning a UPI QR can only SEND money from your account, never receive it.

   Scoring is the same idea as the message check: each red flag has a weight, they are combined with a noisy-OR
   (score = 100 * (1 - product of (1 - weight/100))), and the bands are the same (0-34 safe, 35-69 careful, 70+ scam).
   Heuristics, not proof: we cannot see who really owns a UPI ID, and a merchant code can be faked. */

import type { Band } from "@/lib/api";

/** Why the student has this QR. It changes what is suspicious: a friend's QR may say "refund", a refund QR never is one. */
export type QrIntent = "shop" | "friend" | "receive" | "unsure";

export interface UpiFields {
  scheme: "pay" | "mandate" | "collect";
  pa: string; // payee UPI ID
  pn: string; // payee name
  am: number | null; // preset amount in ₹
  tn: string; // note
  mc: string; // merchant category code
  tr: string; // reference
}

export interface QrFlag {
  type: string;
  title: string;
  reason: string;
  weight: number; // 0-100, combined with a noisy-OR like the message check
}

export interface UpiVerdict {
  score: number;
  band: Band;
  flags: QrFlag[];
  isShop: boolean;
  headline: string;
}

export type QrResult =
  | ({ kind: "upi"; fields: UpiFields } & UpiVerdict)
  | { kind: "link"; url: string }
  | { kind: "text"; text: string };

export interface CheckOptions {
  /** Who the sender says they are, as typed by the student ("Amazon", "SBI", "an OLX buyer"). */
  claimed?: string;
  intent?: QrIntent;
}

/* Handles of real banks and UPI apps (the part after @). Not complete; an unknown one is a caution, not proof. */
export const KNOWN_HANDLES = new Set([
  "ybl", "ibl", "axl", "okaxis", "oksbi", "okhdfcbank", "okicici", "paytm", "ptyes", "ptaxis", "pthdfc", "ptsbi",
  "upi", "apl", "yapl", "rapl", "abfspay", "axisbank", "axisb", "sbi", "hdfcbank", "icici", "kotak", "kbl", "pnb",
  "barodampay", "boi", "cnrb", "unionbank", "uboi", "indus", "idfcbank", "idfcfirst", "fbl", "federal", "yesbank",
  "yesbankltd", "aubank", "rbl", "jio", "airtel", "freecharge", "ikwik", "mobikwik", "postbank", "waicici", "wahdfcbank",
  "wasbi", "waaxis", "slice", "naviaxis", "jupiteraxis", "fam", "superyes", "timecosmos", "dbs", "hsbc", "sc",
  "citi", "citigold", "kvb", "tjsb", "equitas", "dlb", "jkb", "kaypay", "pockets", "amazonpay", "apay", "okbizaxis",
]);

/* Words in a QR note that match "scan to receive" and fee scams. */
const BAIT =
  /\b(refund|cashback|cash back|prize|reward|lottery|lucky|won|winner|gift|kyc|verify|verification|unblock|bonus|receive|claim|job|registration|security deposit|processing fee|task|commission|loan|olx|customs|parcel)\b/i;

/* A name that sounds like a company or a helpdesk, on a QR with no registered-shop code. */
const OFFICIAL_NAME = /\b(customer care|care|support|help ?desk|official|executive|agent|bank|kyc|refund|team|service)\b/i;

const safeDecode = (s: string) => {
  try {
    return decodeURIComponent(s.replace(/\+/g, " "));
  } catch {
    return s;
  }
};

export function parseUpi(raw: string): UpiFields | null {
  const text = raw.trim();
  const m = /^upi:\/\/(pay|mandate|collect)\b/i.exec(text);
  if (!m) return null;
  const q = text.indexOf("?");
  const query = q >= 0 ? text.slice(q + 1) : "";
  const p = new Map<string, string>();
  for (const part of query.split("&")) {
    const [k, ...rest] = part.split("=");
    if (k) p.set(k.toLowerCase(), safeDecode(rest.join("=")).trim());
  }
  const amount = Number((p.get("am") ?? "").replace(/,/g, ""));
  return {
    scheme: m[1].toLowerCase() as UpiFields["scheme"],
    pa: (p.get("pa") ?? "").toLowerCase(),
    pn: p.get("pn") ?? "",
    am: Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) / 100 : null,
    tn: p.get("tn") ?? "",
    mc: p.get("mc") ?? "",
    tr: p.get("tr") ?? "",
  };
}

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const alnum = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export function checkUpi(f: UpiFields, opts: CheckOptions = {}): UpiVerdict {
  const intent = opts.intent ?? "unsure";
  const claimed = (opts.claimed ?? "").trim();
  const flags: QrFlag[] = [];
  const isShop = Boolean(f.mc) && f.mc !== "0000";
  const handle = f.pa.split("@")[1] ?? "";

  if (intent === "receive") {
    flags.push({
      type: "receive_trap",
      weight: 92,
      title: "You were told this QR pays you",
      reason:
        "A UPI QR can only take money out of your account. You never scan a QR, or enter your PIN, to receive money. Anyone who says otherwise is running the \"scan to receive\" scam.",
    });
  }
  if (!f.pa || !/^[^@\s]+@[^@\s]+$/.test(f.pa)) {
    flags.push({ type: "bad_qr", weight: 60, title: "Not a normal payment QR", reason: "It has no proper UPI ID. Real payment QRs always show one." });
  }
  if (f.scheme === "mandate") {
    flags.push({
      type: "mandate",
      weight: 70,
      title: "Sets up repeat debits (AutoPay)",
      reason: "This QR doesn't pay once. Approving it lets this payee take money from your account again and again.",
    });
  } else if (f.scheme === "collect") {
    flags.push({
      type: "collect",
      weight: 70,
      title: "It is a request for money",
      reason: "A collect request asks your UPI app to approve a payment out of your account. Scammers send these as \"receive\" links.",
    });
  }
  if (f.am !== null && !isShop) {
    flags.push({
      type: "preset_amount",
      weight: intent === "friend" ? 15 : 35,
      title: `Set to take ${rupees(f.am)} from you`,
      reason: "The amount is already filled in and goes to a person, not a shop. Someone wants this exact amount from you.",
    });
  } else if (f.am !== null) {
    flags.push({
      type: "preset_amount",
      weight: 10,
      title: `Amount already filled in: ${rupees(f.am)}`,
      reason: "Shops sometimes do this at billing. Check it matches your bill before you pay.",
    });
  }
  const bait = BAIT.exec(`${f.tn} ${f.pn}`);
  if (bait) {
    flags.push({
      type: "bait_note",
      weight: intent === "friend" ? 25 : 65,
      title: `Says "${bait[1].toLowerCase()}"`,
      reason:
        intent === "friend"
          ? "Friends write \"refund\" or \"claim\" in notes too, so this counts for less. Make sure you really know this person."
          : "Refunds, prizes, cashback and KYC never need you to scan or pay. This is how the \"scan to receive\" scam works.",
    });
  }
  if (!isShop && f.pn && OFFICIAL_NAME.test(f.pn)) {
    flags.push({
      type: "official_name",
      weight: 40,
      title: `"${f.pn}" sounds official, but it's a person's UPI ID`,
      reason: "Companies and banks collect money through registered business accounts, which carry a shop code. This QR has none.",
    });
  }
  if (claimed) {
    const want = alnum(claimed);
    const have = alnum(`${f.pn} ${f.pa}`);
    if (want.length >= 2 && !have.includes(want)) {
      flags.push({
        type: "impersonation",
        weight: 55,
        title: `Pays "${f.pn || f.pa}", not ${claimed}`,
        reason: "The message says it's from one name, but the money goes to someone else.",
      });
    }
  }
  if (handle && !KNOWN_HANDLES.has(handle)) {
    flags.push({
      type: "unknown_handle",
      weight: 15,
      title: `Unusual UPI handle "@${handle}"`,
      reason: "Not one of the common bank or app handles. Not proof of a scam, but check who it is.",
    });
  }
  if (!isShop && f.pa) {
    if (intent === "shop") {
      flags.push({
        type: "personal_for_shop",
        weight: 15,
        title: "You said it's a shop, but it pays a person's ID",
        reason: "There's no shop code in this QR. Small vendors often use personal QRs, so check that the name matches the board.",
      });
    } else if (intent !== "friend") {
      flags.push({
        type: "personal_id",
        weight: 10,
        title: "Pays a person, not a registered shop",
        reason: "There's no shop code in this QR. Fine for a friend, risky when a \"company\" sends it.",
      });
    }
  }

  const score = Math.round(100 * (1 - flags.reduce((acc, fl) => acc * (1 - fl.weight / 100), 1)));
  const band: Band = score >= 70 ? "scam" : score >= 35 ? "caution" : "safe";
  return { score, band, flags, isShop, headline: headlineFor(band, f, intent) };
}

function headlineFor(band: Band, f: UpiFields, intent: QrIntent): string {
  if (intent === "receive") return "Don't scan this. A QR can only take money from you.";
  if (f.scheme === "mandate") return band === "scam" ? "Don't scan this. It would set up repeat debits." : "Check before you approve: this is a repeat debit.";
  if (f.scheme === "collect") return "Don't approve this. It is a request for your money.";
  if (band === "scam") return "Don't scan this. It would take money from you.";
  if (band === "caution") return "Check before you pay.";
  return "Looks like a normal payment QR.";
}

export function classifyQr(raw: string, opts: CheckOptions = {}): QrResult {
  const text = raw.trim().slice(0, 2000);
  const upi = parseUpi(text);
  if (upi) return { kind: "upi", fields: upi, ...checkUpi(upi, opts) };
  if (/^https?:\/\//i.test(text)) return { kind: "link", url: text };
  return { kind: "text", text };
}
