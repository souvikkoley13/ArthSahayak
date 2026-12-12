"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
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

function formatSignal(v: number | null | undefined): string {
  return v === null || v === undefined ? "Not used" : `${Math.round(v)} / 100`;
}

function formatAge(days: number | null): string {
  if (days === null) return "age unknown";
  if (days < 30) return `${days} day${days === 1 ? "" : "s"} old`;
  if (days < 365) return `${Math.round(days / 30)} months old`;
  return `${(days / 365).toFixed(1)} years old`;
}

const MESH_CLASS: Record<Band, string> = {
  safe: "mesh-safe border-emerald-200/80",
  caution: "mesh-caution border-amber-200/80",
  scam: "mesh-scam border-rose-200/80",
};

const BAR_COLOR: Record<Band, string> = {
  safe: "bg-safe",
  caution: "bg-caution",
  scam: "bg-scam",
};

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
        <span className="font-medium text-mute">{label}</span>
        <span className="font-semibold tabular-nums text-ink">{formatSignal(value)}</span>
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
              className={`h-1.5 rounded-full transition-colors ${
                active ? BAR_COLOR[band] : "bg-slate-200/80"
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
  const isDemo = params.get("demo") === "priya";

  const [text, setText] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [lang, setLang] = useState<Lang>("en");
  const [loading, setLoading] = useState(false);
  const [usedImage, setUsedImage] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalyzeResponse | null>(null);
  const autoRan = useRef(false);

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

  const busy = loading;

  return (
    <div className="fit-stack">
      <header className="rise max-w-2xl">
        <h1 className="display display-fit text-onbg">
          Paste it.
          <br />
          We&apos;ll check it.
        </h1>
        <p className="fit-lede max-w-xl leading-relaxed text-onbg-soft">
          A job offer, a DM, an SMS or a screenshot. You get a score, the exact red flags, and something safer to do instead.
        </p>
      </header>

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

        <div className="mt-1 flex flex-wrap items-center gap-2 px-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setText(PRIYA.scam);
              setImage(null);
            }}
            className="inline-flex min-h-11 items-center rounded-full border border-white/15 bg-white/[0.07] px-3.5 text-xs font-medium text-onbg transition hover:bg-white/15 disabled:opacity-60"
          >
            Use Priya&apos;s scam message
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setText(PRIYA.real);
              setImage(null);
            }}
            className="inline-flex min-h-11 items-center rounded-full border border-white/15 bg-white/[0.07] px-3.5 text-xs font-medium text-onbg transition hover:bg-white/15 disabled:opacity-60"
          >
            Use a genuine offer
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <UploadBox onChange={setImage} disabled={busy} />
            <LangToggle value={lang} onChange={setLang} />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rim-button rounded-full bg-paper px-6 text-sm font-semibold text-ink shadow-[0_10px_30px_rgba(10,14,8,0.35)] transition hover:bg-white disabled:opacity-60 sm:w-auto"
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
      </form>

      {error && (
        <p
          role="alert"
          className="rounded-[24px] border border-rose-200 bg-rose-50 p-4 text-base font-medium text-scam"
        >
          {error}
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
                <div className="flex items-center justify-center rounded-[34px] border border-line bg-paper p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:col-span-5">
                  <ScoreDial score={result.score} band={result.band} />
                </div>

                <div
                  className={`flex flex-col justify-between gap-5 rounded-[34px] border p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:col-span-7 ${MESH_CLASS[result.band]}`}
                >
                  <div>
                    <span className="inline-flex items-center rounded-full border border-line/80 bg-white/80 px-2.5 py-0.5 text-xs font-semibold text-mute">
                      Verdict
                    </span>
                    <p className="mt-2.5 text-base leading-relaxed text-ink">{result.explanation}</p>
                  </div>

                  <div className="space-y-2.5 rounded-[24px] border border-line/70 bg-white/75 p-3.5">
                    <p className="text-xs font-semibold uppercase tracking-wide text-mute">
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
                <h2 className="mb-3 text-sm font-semibold text-mute">Message breakdown</h2>
                <div className="rounded-[24px] border border-line/80 bg-soft p-4">
                  <HighlightedText text={result.text} flags={result.flags} />
                </div>

                <details className="mt-4 rounded-[24px] border border-line bg-paper">
                  <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-2 px-4 text-sm font-semibold text-ink">
                    <span>Why this score</span>
                    <span className="rounded-full border border-line bg-soft px-2.5 py-0.5 text-xs font-semibold tabular-nums text-mute">
                      {result.flags.length} {result.flags.length === 1 ? "flag" : "flags"}
                    </span>
                  </summary>
                  <div className="space-y-4 border-t border-line p-4">
                    <FlagList text={result.text} flags={result.flags} />

                    {result.domains.length > 0 && (
                      <div className="rounded-[24px] border border-line bg-soft p-3.5">
                        <h3 className="text-xs font-semibold uppercase tracking-wide text-mute">
                          Domains found
                        </h3>
                        <ul className="mt-2 space-y-1.5 text-sm text-mute">
                          {result.domains.map((d) => (
                            <li key={d.host} className="break-all">
                              <span className="font-semibold text-ink">{d.host}</span>:{" "}
                              <span className="tabular-nums">{formatAge(d.age_days)}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </details>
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
    </div>
  );
}
