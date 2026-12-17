"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import QrScanner from "@/components/QrScanner";
import ScoreDial from "@/components/ScoreDial";
import { recordQrCatch } from "@/lib/impact";
import { decodeQrFile } from "@/lib/qr";
import { classifyQr, type QrIntent } from "@/lib/upi";

const MESH = {
  safe: "mesh-safe border-emerald-200/80",
  caution: "mesh-caution border-amber-200/80",
  scam: "mesh-scam border-rose-200/80",
} as const;

const INTENTS: { value: QrIntent; label: string }[] = [
  { value: "shop", label: "Pay a shop" },
  { value: "friend", label: "Pay a friend" },
  { value: "receive", label: "Get a refund, prize or payment" },
  { value: "unsure", label: "Not sure" },
];

/* The three demo QRs, as the text inside them (the same ones as the PNGs in /public/samples, made by tools/make_sample_qrs.py).
   Judges can try all three without a phone, and a phone can scan the PNGs off another screen. */
export const QR_SAMPLES: { label: string; raw: string; claimed: string; intent: QrIntent; image: string }[] = [
  {
    label: "“Scan to get refund” QR",
    raw: "upi://pay?pa=refund.desk2041@axl&pn=Customer%20Care&am=4999&tn=Refund%20approved%20scan%20to%20receive&cu=INR",
    claimed: "Amazon",
    intent: "unsure",
    image: "/samples/qr-refund-scam.png",
  },
  {
    label: "OLX buyer “sending” money",
    raw: "upi://pay?pa=9876543210@ybl&pn=Rahul&am=12000&tn=OLX%20payment%20receive&cu=INR",
    claimed: "",
    intent: "unsure",
    image: "/samples/qr-olx-scam.png",
  },
  {
    label: "Canteen counter QR",
    raw: "upi://pay?pa=sharmacanteen@okaxis&pn=Sharma%20Canteen&mc=5812&cu=INR",
    claimed: "",
    intent: "shop",
    image: "/samples/qr-canteen-safe.png",
  },
];

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

interface Props {
  /** The QR held a website: hand it to the message check. */
  onCheckLink: (url: string) => void;
}

export default function QrCheck({ onCheckLink }: Props) {
  const [raw, setRaw] = useState<string | null>(null);
  const [fromSample, setFromSample] = useState(false);
  const [claimed, setClaimed] = useState("");
  const [intent, setIntent] = useState<QrIntent>("unsure");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Re-judged on every change of the chips, so the student sees the effect of "I was told this pays me" at once.
  const result = useMemo(() => (raw ? classifyQr(raw, { claimed, intent }) : null), [raw, claimed, intent]);

  // A real scam QR the student scanned or uploaded (not a demo button) goes in the local "Money kept" tally.
  useEffect(() => {
    if (result?.kind === "upi" && result.band === "scam" && !fromSample) {
      recordQrCatch(result.fields.pn || result.fields.pa || "Unknown payee", result.fields.am);
    }
  }, [result, fromSample]);

  /* The cross: forget the QR, the answers and the result so the next check starts clean. */
  function clearAll() {
    setRaw(null);
    setFromSample(false);
    setClaimed("");
    setIntent("unsure");
    setError(null);
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const text = await decodeQrFile(file);
      if (text) {
        setRaw(text);
        setFromSample(false);
      } else {
        setRaw(null);
        setError("We couldn't find a QR code in that image. Crop closer to the code, hold it straight and try again.");
      }
    } catch (e) {
      setRaw(null);
      setError(e instanceof Error ? e.message : "We couldn't read that image.");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <>
      <div
        className="plate wipe space-y-5 p-4 sm:p-6"
        style={{ ["--d" as string]: "80ms" }}
      >
        <fieldset>
          <legend className="mb-2 text-sm font-semibold text-onbg">Why do you have this QR?</legend>
          <div role="radiogroup" aria-label="Why do you have this QR?" className="flex flex-wrap gap-2">
            {INTENTS.map((o) => {
              const checked = intent === o.value;
              return (
                <button
                  key={o.value}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  onClick={() => setIntent(o.value)}
                  className={`min-h-11 rounded-full px-4 text-sm font-semibold transition ${
                    checked
                      ? "border-2 border-[#12150f] bg-[#fffdf3] text-[#12150f] shadow-[2px_2px_0_#12150f]"
                      : "lg-chip"
                  }`}
                >
                  {o.label}
                </button>
              );
            })}
          </div>
        </fieldset>

        <div>
          <label htmlFor="qr-claimed" className="mb-1.5 block text-sm font-semibold text-onbg">
            Who says they sent it? <span className="font-normal text-onbg-soft">(optional)</span>
          </label>
          <input
            id="qr-claimed"
            value={claimed}
            onChange={(e) => setClaimed(e.target.value)}
            maxLength={60}
            placeholder="e.g. Amazon, SBI, an OLX buyer"
            className="lg-field min-h-12 w-full px-4 text-base"
          />
        </div>

        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => void onFile(e.target.files?.[0])}
        />
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 border-t border-white/10 pt-4">
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="brut-btn rim-button min-h-12 gap-2 px-6" onClick={() => setScanning(true)}>
              <svg viewBox="0 0 20 20" fill="none" className="size-4" aria-hidden="true">
                <path d="M3 7V4a1 1 0 0 1 1-1h3M13 3h3a1 1 0 0 1 1 1v3M17 13v3a1 1 0 0 1-1 1h-3M7 17H4a1 1 0 0 1-1-1v-3M3 10h14" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Scan with camera
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
              className="lg-chip min-h-12 rounded-full px-5 text-sm font-semibold disabled:opacity-60"
            >
              {busy ? "Reading\u2026" : "Upload a photo or screenshot"}
            </button>
            {(raw || claimed || error || intent !== "unsure") && (
              <button
                type="button"
                onClick={clearAll}
                className="lg-chip inline-flex min-h-12 items-center gap-1.5 rounded-full px-4 text-sm font-semibold"
              >
                <svg viewBox="0 0 20 20" fill="none" className="size-3.5" aria-hidden="true">
                  <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
                Clear
              </button>
            )}
          </div>

          <div className="flex min-w-[15rem] flex-1 flex-wrap items-center justify-end gap-x-3 gap-y-2">
            <span className="brut-tag brut-pop brut-yellow -rotate-2" aria-hidden="true">
              Demo
            </span>
            <p className="sr-only">Three demo QR codes to try:</p>
            {QR_SAMPLES.map((sample) => (
              <button
                key={sample.label}
                type="button"
                onClick={() => {
                  setClaimed(sample.claimed);
                  setIntent(sample.intent);
                  setRaw(sample.raw);
                  setFromSample(true);
                  setError(null);
                }}
                className="lg-chip inline-flex min-h-11 items-center rounded-full px-3.5 text-xs font-semibold"
              >
                {sample.label}
              </button>
            ))}
          </div>
        </div>
        <p className="text-xs leading-relaxed text-onbg-soft">
          To test with your own phone, open one of these on another screen and scan it:{" "}
          {QR_SAMPLES.map((s, i) => (
            <span key={s.image}>
              {i > 0 && " · "}
              <a href={s.image} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2">
                {["refund QR", "OLX QR", "canteen QR"][i]}
                <span className="sr-only"> (opens the picture in a new tab)</span>
              </a>
            </span>
          ))}
          .
        </p>
      </div>

      {scanning && (
        <QrScanner
          onClose={() => setScanning(false)}
          onResult={(text) => {
            setRaw(text);
            setFromSample(false);
            setError(null);
            setScanning(false);
          }}
          onPickPhoto={() => {
            setScanning(false);
            fileRef.current?.click();
          }}
        />
      )}

      {error && (
        <p role="alert" className="brut brut-white flex items-start gap-3 p-4 text-base font-medium">
          <span className="brut-tag brut-red shrink-0">Oops</span>
          <span>{error}</span>
        </p>
      )}

      <div aria-live="polite" className="stagger space-y-6">
        {result?.kind === "upi" && (
          <section aria-label="QR result" className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
              <div className={`flex items-center justify-center rounded-[34px] border p-5 sm:col-span-5 ${MESH[result.band]}`}>
                <ScoreDial score={result.score} band={result.band} />
              </div>
              <div className={`rounded-[34px] border p-5 sm:col-span-7 ${MESH[result.band]}`}>
                <span className="brut-tag brut-white">Verdict</span>
                <p className="brut-headline mt-3 text-[1.45rem] sm:text-[1.7rem]">{result.headline}</p>
                <p className="mt-2.5 text-base leading-relaxed text-ink">
                  Scanning a UPI QR can only <b>send</b> money from your account. You never scan a QR or enter your PIN to receive money.
                </p>
                <dl className="brut-well mt-4 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 p-3.5 text-sm">
                  <dt className="font-bold">Pays to</dt>
                  <dd className="break-all">
                    {result.fields.pn || "No name"} ({result.fields.pa || "no UPI ID"})
                  </dd>
                  <dt className="font-bold">Amount</dt>
                  <dd>
                    {result.fields.am
                      ? `${rupees(result.fields.am)} would leave your account`
                      : "None filled in, you would type it"}
                  </dd>
                  {result.fields.tn && (
                    <>
                      <dt className="font-bold">Note</dt>
                      <dd className="break-words">{result.fields.tn}</dd>
                    </>
                  )}
                  <dt className="font-bold">Type</dt>
                  <dd>
                    {result.fields.scheme === "mandate"
                      ? "AutoPay mandate (repeat debit)"
                      : result.fields.scheme === "collect"
                        ? "Collect request"
                        : result.isShop
                          ? "Registered shop"
                          : "A person's UPI ID"}
                  </dd>
                </dl>
              </div>
            </div>

            {result.flags.length > 0 ? (
              <div className="rounded-[34px] border border-line bg-paper p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-mute">
                  <span className="brut-tag brut-white">Why this score</span>
                  <span className="brut-tag brut-red tabular-nums">
                    {result.flags.length} {result.flags.length === 1 ? "flag" : "flags"}
                  </span>
                </h2>
                <ol className="space-y-3">
                  {result.flags.map((f, i) => (
                    <li key={f.type} className="brut-well p-3.5">
                      <div className="flex items-center gap-2.5">
                        <span className="brut-tag brut-red !size-7 shrink-0 justify-center !px-0 !py-0 text-sm tabular-nums" aria-hidden="true">
                          {i + 1}
                        </span>
                        <p className="text-sm font-semibold text-ink">{f.title}</p>
                      </div>
                      <p className="mt-2.5 text-sm leading-relaxed text-ink">{f.reason}</p>
                    </li>
                  ))}
                </ol>
                <p className="mt-3 text-sm text-mute">
                  An automated check on what is inside the QR, not proof. We can&apos;t see who really owns a UPI ID.
                </p>
              </div>
            ) : (
              <p className="rounded-[24px] border border-line bg-paper p-4 text-sm text-mute">
                No warning signs inside this QR. That is not a guarantee: pay only people and shops you know, and check the name your UPI app shows before you enter your PIN.
              </p>
            )}
          </section>
        )}

        {result?.kind === "link" && (
          <div className="rounded-[34px] border border-line bg-paper p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <span className="brut-tag brut-yellow">Not a payment QR</span>
            <p className="mt-3 text-base text-ink">
              This QR opens a website, not a payment: <span className="break-all font-semibold">{result.url}</span>
            </p>
            <button type="button" onClick={() => onCheckLink(result.url)} className="brut-btn rim-button mt-4 min-h-12 px-6">
              Check this link for scams
            </button>
          </div>
        )}

        {result?.kind === "text" && (
          <div className="rounded-[34px] border border-line bg-paper p-5 text-base text-ink shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <span className="brut-tag brut-white">Not a payment QR</span>
            <p className="mt-3">
              This QR only holds text, not a payment: <span className="break-words font-semibold">{result.text}</span>
            </p>
          </div>
        )}
      </div>
    </>
  );
}
