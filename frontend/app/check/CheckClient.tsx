"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { analyze, ApiError, type AnalyzeResponse, type Band, type Lang } from "@/lib/api";
import { PRIYA } from "@/lib/demo";
import UploadBox from "@/components/UploadBox";
import LangToggle from "@/components/LangToggle";
import LoadingSteps from "@/components/LoadingSteps";
import ScoreDial from "@/components/ScoreDial";
import HighlightedText from "@/components/HighlightedText";
import FlagList from "@/components/FlagList";
import GigCards from "@/components/GigCards";
import ShareCard from "@/components/ShareCard";
import ModeTabs from "@/components/ModeTabs";
import QrCheck from "@/components/QrCheck";

type CheckMode = "message" | "qr";

function formatSignal(v: number | null | undefined): string {
  return v === null || v === undefined ? "Not used" : `${Math.round(v)} / 100`;
}

function formatAge(days: number | null): string {
  if (days === null) return "age unknown";
  if (days < 30) return `${days} day${days === 1 ? "" : "s"} old`;
  if (days < 365) return `${Math.round(days / 30)} months old`;
  return `${(days / 365).toFixed(1)} years old`;
}

/** How many flags "Why this score" shows before the "show more" button. */
const FLAG_PREVIEW = 2;

const MESH_CLASS: Record<Band, string> = {
  safe: "mesh-safe border-emerald-200/80",
  caution: "mesh-caution border-amber-200/80",
  scam: "mesh-scam border-rose-200/80",
};

const BAR_COLOR: Record<Band, string> = {
  safe: "bg-[#b8f24b]",
  caution: "bg-[#ffd93d]",
  scam: "bg-[#ff4b3a]",
};

/** "100/100: likely a scam. 6 warning signs..." -> the headline sentence and the rest. */
function splitExplanation(text: string): [string, string] {
  const m = /^(\d{1,3}\/100: [^.]+\.)\s*([\s\S]*)$/.exec(text);
  return m ? [m[1], m[2]] : ["", text];
}

function SignalBar({
  label,
  value,
  band,
}: {
  label: string;
  value: number | null | undefined;
  band: Band;
}) {
  const used = value !== null && value !== undefined;
  const clamped = used ? Math.max(0, Math.min(100, Math.round(value))) : 0;
  const filledSegments = used ? Math.round((clamped / 100) * 10) : 0;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold uppercase tracking-wide text-mute">{label}</span>
        <span className="font-bold tabular-nums text-ink">{formatSignal(value)}</span>
      </div>
      <div
        aria-hidden="true"
        className="grid grid-cols-10 gap-1"
      >
        {Array.from({ length: 10 }, (_, idx) => {
          const active = used && idx < filledSegments;
          return (
            <span
              key={idx}
              className={`h-3 rounded-[2px] border-[1.5px] border-[#12150f] transition-colors ${
                active ? BAR_COLOR[band] : "bg-[#fffdf3]"
              }`}
            />
          );
        })}
      </div>
    </div>
  );
}

export default function CheckClient() {
  const params = useSearchParams();
  const router = useRouter();
  const isDemo = params.get("demo") === "priya";
  const mode: CheckMode = params.get("mode") === "qr" ? "qr" : "message";
  const linkParam = (params.get("text") ?? "").slice(0, 4000); // a link handed over by the QR check

  const [text, setText] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [lang, setLang] = useState<Lang>("en");
  const [loading, setLoading] = useState(false);
  const [usedImage, setUsedImage] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalyzeResponse | null>(null);
  const [showAllFlags, setShowAllFlags] = useState(false);
  const autoRan = useRef(false);
  const ranLink = useRef("");
  const [uploadKey, setUploadKey] = useState(0); // bumping it empties the screenshot box

  async function run(input: { text: string; image: string | null; lang: Lang }) {
    const trimmed = input.text.trim();
    if (!trimmed && !input.image) {
      setError("Paste a message or upload a screenshot first.");
      return;
    }
    setError(null);
    setResult(null);
    setUsedImage(Boolean(input.image));
    setLoading(true);
    try {
      const res = await analyze({
        lang: input.lang,
        ...(trimmed ? { text: trimmed } : {}),
        ...(input.image ? { image_b64: input.image } : {}),
      });
      setResult(res);
      setShowAllFlags(false);
    } catch (e) {
      setError(
        e instanceof ApiError ? e.message : "Something went wrong. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!isDemo || autoRan.current) return;
    autoRan.current = true; // guards against StrictMode's double effect
    setText(PRIYA.scam);
    void run({ text: PRIYA.scam, image: null, lang: "en" });
  }, [isDemo]);

  // A website found inside a QR: check it as a message straight away.
  useEffect(() => {
    if (!linkParam || mode !== "message" || ranLink.current === linkParam) return;
    ranLink.current = linkParam;
    setText(linkParam);
    void run({ text: linkParam, image: null, lang });
  }, [linkParam, mode, lang]);

  /* The cross: empty the message, the screenshot and the result so the next check starts clean. */
  function clearAll() {
    setText("");
    setImage(null);
    setUploadKey((k) => k + 1);
    setResult(null);
    setError(null);
    setUsedImage(false);
    setShowAllFlags(false);
    if (linkParam || isDemo) router.replace("/check", { scroll: false }); // forget ?demo= and ?text= too
  }

  function setMode(next: CheckMode) {
    router.replace(next === "qr" ? "/check?mode=qr" : "/check", { scroll: false });
  }

  const busy = loading;

  return (
    <div className="fit-stack">
      <header className="rise max-w-2xl">
        <h1 className="display display-fit text-onbg">
          {mode === "qr" ? (
            <>
              Scan it.
              <br />
              Before you pay.
            </>
          ) : (
            <>
              Paste it.
              <br />
              We&apos;ll check it.
            </>
          )}
        </h1>
        <p className="fit-lede max-w-xl leading-relaxed text-onbg-soft">
          {mode === "qr"
            ? "Someone sent you a QR \u201Cto receive\u201D a refund or a payment? Scan it here first. We show who it really pays and why it's a trap. Nothing leaves your phone."
            : "A job offer, a DM, an SMS or a screenshot. You get a score, the exact red flags, and something safer to do instead."}
        </p>
        <div className="mt-4">
          <ModeTabs
            label="What to check"
            idPrefix="check"
            value={mode}
            onChange={setMode}
            options={[
              { value: "message", label: "Message" },
              { value: "qr", label: "UPI QR" },
            ]}
          />
        </div>
      </header>

      <div id="check-panel" role="tabpanel" aria-labelledby={`check-tab-${mode}`} className="fit-stack">
        {mode === "qr" ? (
          <QrCheck onCheckLink={(url) => router.push(`/check?text=${encodeURIComponent(url)}`)} />
        ) : (
          <>

      <form
        className="plate wipe p-4 transition focus-within:border-white/30 sm:p-6" style={{ ["--d" as string]: "80ms" }}
        onSubmit={(e) => {
          e.preventDefault();
          void run({ text, image, lang });
        }}
      >
        <label htmlFor="message" className="sr-only">
          Message
        </label>
        <textarea
          id="message"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={5}
          maxLength={5000}
          disabled={busy}
          placeholder="Paste the job offer, WhatsApp message, or SMS here…"
          className="min-h-36 w-full resize-y border-0 bg-transparent p-2 text-base leading-relaxed text-onbg placeholder:text-white/55 focus:outline-none disabled:opacity-60"
        />

        <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-1">
          <div className="flex flex-wrap items-center gap-2">
            <UploadBox key={uploadKey} onChange={setImage} disabled={busy} />
            {(text || image || result || error) && (
              <button
                type="button"
                onClick={clearAll}
                disabled={busy}
                className="lg-chip inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold disabled:opacity-60"
              >
                <svg viewBox="0 0 20 20" fill="none" className="size-3.5" aria-hidden="true">
                  <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
                Clear
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
            <span className="brut-tag brut-pop brut-yellow -rotate-2" aria-hidden="true">
              Demo
            </span>
            <p className="sr-only">Two demo messages to try:</p>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setText(PRIYA.scam);
                setImage(null);
                setUploadKey((k) => k + 1);
              }}
              className="lg-chip inline-flex min-h-11 items-center rounded-full px-3.5 text-xs font-semibold disabled:opacity-60"
            >
              Use Priya&apos;s scam message
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setText(PRIYA.real);
                setImage(null);
                setUploadKey((k) => k + 1);
              }}
              className="lg-chip inline-flex min-h-11 items-center rounded-full px-3.5 text-xs font-semibold disabled:opacity-60"
            >
              Use a genuine offer
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-4 border-t border-white/10 pt-4">
          <p className="flex max-w-[22rem] items-center gap-2 text-xs leading-snug text-onbg-soft">
            <span className="brut-tag brut-pop brut-yellow shrink-0" aria-hidden="true">
              Your turn
            </span>
            <span>
              <strong className="font-bold text-onbg">Paste any message</strong> you want to check and we&apos;ll show its scam
              probability.
            </span>
          </p>

          <div className="flex w-full flex-wrap items-end justify-end gap-x-4 gap-y-3 sm:w-auto">
            <div className="flex flex-col items-start gap-1.5">
              <span id="lang-caption" className="px-1 text-xs font-semibold text-onbg-soft">
                Explain the result in
              </span>
              <LangToggle value={lang} onChange={setLang} />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="brut-btn rim-button min-h-12 w-full gap-2 px-6 disabled:opacity-60 sm:w-auto"
              data-spec
              suppressHydrationWarning
            >
              <span>{busy ? "Checking…" : "Check for scam"}</span>
              {!busy && (
                <svg viewBox="0 0 20 20" fill="none" className="size-4" aria-hidden="true">
                  <path
                    d="M4.5 10H15.5M15.5 10L11 5.5M15.5 10L11 14.5"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </button>
          </div>
        </div>
      </form>

      {error && (
        <p
          role="alert"
          className="brut brut-white flex items-start gap-3 p-4 text-base font-medium"
        >
          <span className="brut-tag brut-red shrink-0">Oops</span>
          <span>{error}</span>
        </p>
      )}

      <div aria-live="polite" className="stagger space-y-6">
        {loading && <LoadingSteps image={usedImage} />}

        {result && !loading && (
          <>
            {result.mode === "rules_only" && (
              <p className="rounded-[24px] border border-line bg-paper p-3.5 text-sm text-mute shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                Our AI check was unavailable, so this result uses pattern rules only. Treat it as a first
                pass and verify independently.
              </p>
            )}

            <section aria-label="Result" className="space-y-4">
              {/* Top Bento Row */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                <div className={`flex items-center justify-center rounded-[34px] border p-5 sm:col-span-5 ${MESH_CLASS[result.band]}`}>
                  <ScoreDial score={result.score} band={result.band} />
                </div>

                <div
                  className={`flex flex-col justify-between gap-5 rounded-[34px] border p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:col-span-7 ${MESH_CLASS[result.band]}`}
                >
                  <div>
                    <span className="brut-tag brut-white">Verdict</span>
                    {(() => {
                      const [headline, rest] = splitExplanation(result.explanation);
                      return (
                        <>
                          {headline && <p className="brut-headline mt-3 text-[1.45rem] sm:text-[1.7rem]">{headline}</p>}
                          <p className="mt-2.5 text-base leading-relaxed text-ink">{rest}</p>
                        </>
                      );
                    })()}
                  </div>

                  <div className="brut-well space-y-3 p-3.5">
                    <p className="text-xs font-bold uppercase tracking-widest text-ink">
                      Signal breakdown
                    </p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <SignalBar label="AI" value={result.signals.llm} band={result.band} />
                      <SignalBar label="Rules" value={result.signals.rules} band={result.band} />
                      <SignalBar label="Model" value={result.signals.model} band={result.band} />
                      <SignalBar label="Domain" value={result.signals.domain} band={result.band} />
                    </div>
                  </div>
                </div>
              </div>

              {/* Middle Card: Highlighted Message */}
              <div className="rounded-[34px] border border-line bg-paper p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-mute">
                  <span className="brut-tag brut-white">Message breakdown</span>
                  {result.flags.length > 0 && <span className="text-xs">flagged phrases are highlighted</span>}
                </h2>
                <div className="brut-well p-4">
                  <HighlightedText text={result.text} flags={result.flags} />
                </div>

                <section aria-labelledby="why-heading" className="mt-4 rounded-[24px] border border-line bg-paper p-4">
                  <div className="flex min-h-10 items-center justify-between gap-2">
                    <h3 id="why-heading" className="text-base font-semibold text-ink">
                      Why this score
                    </h3>
                    <span className={`brut-tag tabular-nums ${result.flags.length > 0 ? "brut-red" : "brut-lime"}`}>
                      {result.flags.length} {result.flags.length === 1 ? "flag" : "flags"}
                    </span>
                  </div>

                  <div className="mt-3 space-y-4">
                    <FlagList
                      text={result.text}
                      flags={result.flags}
                      limit={showAllFlags ? undefined : FLAG_PREVIEW}
                    />

                    {result.flags.length > FLAG_PREVIEW && (
                      <button
                        type="button"
                        onClick={() => setShowAllFlags((v) => !v)}
                        aria-expanded={showAllFlags}
                        className="brut-btn brut-yellow"
                      >
                        {showAllFlags
                          ? "Show fewer"
                          : `Show ${result.flags.length - FLAG_PREVIEW} more ${
                              result.flags.length - FLAG_PREVIEW === 1 ? "flag" : "flags"
                            }`}
                        <span aria-hidden="true">{showAllFlags ? "↑" : "↓"}</span>
                      </button>
                    )}

                    {result.domains.length > 0 && (
                      <div className="brut-well p-3.5">
                        <h4 className="text-xs font-bold uppercase tracking-widest text-ink">
                          Domains found
                        </h4>
                        <ul className="mt-2.5 space-y-2 text-sm text-ink">
                          {result.domains.map((d) => (
                            <li key={d.host} className="flex flex-wrap items-center gap-2 break-all">
                              <span className="font-bold">{d.host}</span>
                              <span
                                className={`brut-tag tabular-nums normal-case tracking-normal ${
                                  d.age_days !== null && d.age_days < 180 ? "brut-red" : "brut-white"
                                }`}
                              >
                                {formatAge(d.age_days)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </section>
              </div>
            </section>

            <GigCards alternatives={result.alternatives} />

            <ShareCard score={result.score} band={result.band} />

            {isDemo && (
              <div>
                <Link
                  href="/buy?demo=priya"
                  className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-paper px-6 text-base font-semibold text-ink transition hover:bg-white sm:w-auto"
                >
                  Next: Priya wants to buy earbuds →
                </Link>
              </div>
            )}
          </>
        )}
      </div>
          </>
        )}
      </div>
    </div>
  );
}
