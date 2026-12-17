"use client";

import { useRef, useState } from "react";
import { ApiError, parseSpends, transcribe, type SpendCategory } from "@/lib/api";
import {
  CATEGORY_LABEL, addEntries, clearPlan, clearSample, deleteEntry, diaryStore, downloadCsv, hasSample, loadPriyaWeek,
  planStore, setPlan, summarise, todayIso, type DiaryEntry,
} from "@/lib/diary";
import { qrCatchStore, qrCatchTotal } from "@/lib/impact";
import { createLimiter, joinPhrases } from "@/lib/phrases";
import { useVoiceNote } from "@/lib/useVoiceNote";
import { savedByWaiting, wishStore } from "@/lib/wishlist";
import Link from "next/link";

const rupees = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const digits = (v: string, max = 7) => v.replace(/\D/g, "").slice(0, max);
type Draft = Omit<DiaryEntry, "id">;

export const DIARY_SAMPLES = [
  "chai 20, samosa 30, auto 60",
  "kal recharge 299 aur movie 250",
  "Rs.500 debited from a/c XX1234 to SWIGGY on 16-12",
  "चाय 20, ऑटो 60, कल रिचार्ज 299",
];

export default function DiaryClient() {
  const entries = diaryStore.useValue();
  const plan = planStore.useValue();
  const wishes = wishStore.useValue();
  const caught = qrCatchStore.useValue();

  const [text, setText] = useState("");
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [readBy, setReadBy] = useState<{ rule: number; ai: number } | null>(null);
  const [unparsed, setUnparsed] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null); // shown right under the mic button, not far below
  const [hearing, setHearing] = useState(""); // the instant rough text from the browser's own recognizer, when it has one
  const slots = useRef<string[]>([]); // Gemini's text for each spoken phrase, by position
  const baseText = useRef(""); // what was already in the box when the student tapped Speak
  const limit = useRef(createLimiter(2));
  const [planAmount, setPlanAmount] = useState("");
  const [planDays, setPlanDays] = useState("");
  const [editingPlan, setEditingPlan] = useState(false);

  const today = todayIso();
  const sum = summarise(entries, plan, today);
  const maxCat = sum.categories[0]?.[1] ?? 0;
  const kept = savedByWaiting(wishes);
  const caughtTotal = qrCatchTotal(caught);

  async function parse(input = text) {
    if (!input.trim()) {
      setError("Type or say what you spent, like “chai 20, auto 60”.");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await parseSpends(input.trim(), today);
      setDrafts(res.entries.map((e) => ({ item: e.item, amount: e.amount, category: e.category, date: e.date, kind: e.kind })));
      setReadBy({ rule: res.entries.filter((e) => e.source === "rule").length, ai: res.entries.filter((e) => e.source === "ai").length });
      setUnparsed(res.unparsed);
      if (res.entries.length === 0) setError("We couldn't find any amounts. Add the rupees after each item, like “lunch 80”.");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  /* Live voice typing. While the student talks, every phrase (found by the pause after it) goes to Gemini at once and its
     text is added to the box the moment it comes back, in the order spoken, so the box fills as they speak. Where the
     browser has its own speech recognition (desktop Chrome, Edge, Safari) a rough "Hearing:" line shows instantly and is
     replaced by Gemini's accurate text. English, Hindi and Hinglish need no setting. After Stop the rows are read by the
     normal parser, and the student still checks them before anything is saved. */
  const voice = useVoiceNote({
    onPhrase: async (wav, index) => {
      slots.current[index] = ""; // reserve the place so a late phrase keeps its order
      try {
        const { text: said } = await limit.current(() => transcribe(wav));
        slots.current[index] = said;
        setText(joinPhrases([baseText.current, ...slots.current]));
      } catch (e) {
        if (e instanceof ApiError && e.status === 422) return; // nothing intelligible in that phrase: skip it quietly
        throw e;
      }
    },
    onFinish: async () => {
      setHearing("");
      const joined = joinPhrases([baseText.current, ...slots.current]);
      if (!joined) {
        setVoiceError((v) => v ?? "We couldn't make out what you said. Try again, a little closer to the phone, or type it.");
        return;
      }
      setText(joined);
      await parse(joined);
    },
    onError: (message) => setVoiceError(message),
    onPreview: (t) => setHearing(t),
  });

  function startVoice() {
    setError(null);
    setVoiceError(null);
    setHearing("");
    baseText.current = text.trim();
    slots.current = [];
    void voice.start();
  }

  /* The cross: empty the box and any rows waiting to be saved (saved entries stay). */
  function clearBox() {
    voice.cancel();
    slots.current = [];
    baseText.current = "";
    setHearing("");
    setText("");
    setDrafts([]);
    setReadBy(null);
    setUnparsed([]);
    setError(null);
    setVoiceError(null);
  }

  function editDraft(i: number, patch: Partial<Draft>) {
    setDrafts((d) => d.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  }

  function save() {
    const good = drafts.filter((d) => d.item.trim() && d.amount > 0);
    if (good.length === 0) return;
    addEntries(good);
    setDrafts([]);
    setReadBy(null);
    setUnparsed([]);
    setText("");
  }

  function savePlan() {
    const made = setPlan(Number(planAmount), Number(planDays));
    if (!made) {
      setError("Tell us how much money you have and for how many days, like ₹1800 for 12 days.");
      return;
    }
    setError(null);
    setEditingPlan(false);
  }

  const showPlanForm = !plan || editingPlan;
  const p = sum.plan;
  const planTone = !p ? "" : p.todayLeft < 0 || p.left < 0 ? "mesh-scam border-rose-200/80" : p.shortBy ? "mesh-caution border-amber-200/80" : "mesh-safe border-emerald-200/80";

  return (
    <div className="fit-stack">
      <header className="rise max-w-2xl">
        <h1 className="display display-fit text-onbg">
          Say it.
          <br />
          We&apos;ll note it.
        </h1>
        <p className="fit-lede max-w-xl leading-relaxed text-onbg-soft">
          Tell us what you spent the way you&apos;d tell a friend: &ldquo;chai 20, auto 60, kal recharge 299&rdquo;. Type it, say it,
          or paste a bank SMS. Your diary is saved only on this phone.
        </p>
      </header>

      <form
        className="plate wipe space-y-4 p-4 sm:p-6"
        style={{ ["--d" as string]: "80ms" }}
        onSubmit={(e) => {
          e.preventDefault();
          void parse();
        }}
      >
        <label htmlFor="spends" className="block text-sm font-semibold text-onbg">
          What did you spend?
        </label>
        <textarea
          id="spends"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={2000}
          rows={3}
          disabled={loading}
          readOnly={voice.state !== "idle"}
          placeholder="chai 20, samosa 30, auto 60"
          className="lg-field w-full resize-y px-4 py-3 text-base leading-relaxed disabled:opacity-60"
        />
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={loading || voice.state !== "idle"} className="brut-btn rim-button min-h-12 px-6 disabled:opacity-60" data-spec>
              {loading ? "Reading\u2026" : "Add to diary"}
            </button>
            <button
              type="button"
              onClick={() => {
                if (voice.state === "recording") voice.stop();
                else startVoice();
              }}
              disabled={voice.state === "finishing" || loading}
              aria-pressed={voice.state === "recording"}
              className={`inline-flex min-h-12 items-center gap-2 rounded-full px-5 text-sm font-semibold transition disabled:opacity-60 ${
                voice.state === "recording" ? "border-2 border-[#12150f] bg-[#ff5a49] text-[#12150f] shadow-[2px_2px_0_#12150f]" : "lg-chip"
              }`}
            >
              {voice.state === "recording" ? (
                <>
                  <span className="size-2.5 animate-pulse rounded-full bg-[#12150f]" aria-hidden="true" />
                  Stop &middot; 0:{String(voice.seconds).padStart(2, "0")}
                </>
              ) : voice.state === "finishing" ? (
                "Finishing\u2026"
              ) : (
                <>
                  <svg viewBox="0 0 20 20" fill="none" className="size-4" aria-hidden="true">
                    <rect x="7" y="2.5" width="6" height="10" rx="3" stroke="currentColor" strokeWidth="1.7" />
                    <path d="M4.5 9.5a5.5 5.5 0 0 0 11 0M10 15v2.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                  </svg>
                  Speak
                </>
              )}
            </button>
            {(text || drafts.length > 0 || error || voiceError) && (
              <button
                type="button"
                onClick={clearBox}
                disabled={loading}
                className="lg-chip inline-flex min-h-12 items-center gap-1.5 rounded-full px-4 text-sm font-semibold disabled:opacity-60"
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
            <p className="sr-only">Sample lines to try:</p>
            {DIARY_SAMPLES.map((s) => (
              <button
                key={s}
                type="button"
                disabled={loading || voice.state !== "idle"}
                className="lg-chip inline-flex min-h-11 items-center rounded-full px-3.5 text-xs font-semibold disabled:opacity-60"
                onClick={() => {
                  setText(s);
                  void parse(s);
                }}
              >
                {s.length > 30 ? `${s.slice(0, 28)}\u2026` : s}
              </button>
            ))}
          </div>
        </div>
        <div role="status" className="min-h-5 text-xs leading-snug text-onbg-soft">
          {voiceError ? (
            <p role="alert" className="font-semibold text-scam">
              {voiceError}
            </p>
          ) : voice.state === "recording" ? (
            <>
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>Listening. Talk normally and pause between items: each one appears as you go.</span>
                <span
                  aria-hidden="true"
                  className="h-2.5 w-28 shrink-0 overflow-hidden rounded-[3px] border-[1.5px] border-[#12150f] bg-[#fffdf3]"
                >
                  <span className="block h-full bg-[#b8f24b] transition-[width] duration-100" style={{ width: `${Math.round(voice.level * 100)}%` }} />
                </span>
              </span>
              {hearing && (
                <span className="mt-1 block text-onbg-soft">
                  <strong className="font-semibold text-onbg">Hearing:</strong> {hearing}
                </span>
              )}
              {voice.silent && (
                <span className="mt-1 block font-semibold text-scam">
                  We can&apos;t hear any sound yet. Check that your microphone isn&apos;t muted and is the selected input.
                </span>
              )}
            </>
          ) : voice.state === "finishing" ? (
            "Finishing the last phrase\u2026"
          ) : (
            "Tap Speak and just talk: English, Hindi or Hinglish, no setting needed. Your voice goes to Google Gemini to become text and is not stored."
          )}
        </div>
      </form>

      {error && (
        <p role="alert" className="brut brut-white flex items-start gap-3 p-4 text-base font-medium">
          <span className="brut-tag brut-red shrink-0">Oops</span>
          <span>{error}</span>
        </p>
      )}

      {drafts.length > 0 && (
        <section aria-labelledby="check-heading" className="rounded-[34px] border border-line bg-paper p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="check-heading" className="text-lg font-medium tracking-tight text-ink">
              Check these, then save
            </h2>
            {readBy && (
              <span className={`brut-tag normal-case tracking-normal ${readBy.ai === 0 ? "brut-lime" : "brut-white"}`}>
                {readBy.ai === 0 ? "Read with no AI call" : `Rules read ${readBy.rule}, AI helped with ${readBy.ai}`}
              </span>
            )}
          </div>
          <ul className="mt-3 space-y-2">
            {drafts.map((d, i) => (
              <li key={i} className="brut-well flex flex-wrap items-center gap-2 p-3">
                <input
                  aria-label="Item"
                  value={d.item}
                  maxLength={60}
                  onChange={(e) => editDraft(i, { item: e.target.value })}
                  className="lg-field min-h-10 w-full px-3 text-sm sm:w-auto sm:min-w-[8rem] sm:flex-1"
                />
                <input
                  aria-label="Amount in rupees"
                  inputMode="numeric"
                  value={d.amount}
                  onChange={(e) => editDraft(i, { amount: Number(digits(e.target.value, 7)) || 0 })}
                  className="lg-field min-h-10 w-24 px-3 text-sm tabular-nums"
                />
                <select
                  aria-label="Category"
                  value={d.category}
                  onChange={(e) => editDraft(i, { category: e.target.value as SpendCategory })}
                  className="lg-field min-h-10 px-2 text-sm"
                >
                  {Object.entries(CATEGORY_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
                <span className="brut-tag brut-white normal-case tracking-normal">
                  {d.kind === "income" ? "money in" : d.date === today ? "today" : d.date}
                </span>
                <button type="button" className="min-h-10 px-1 text-xs font-semibold underline underline-offset-2" onClick={() => setDrafts((x) => x.filter((_, j) => j !== i))}>
                  Remove<span className="sr-only"> {d.item}</span>
                </button>
              </li>
            ))}
          </ul>
          {unparsed.length > 0 && (
            <p className="mt-3 text-sm text-mute">Couldn&apos;t read: {unparsed.join(" · ")}. Add the amount and try again.</p>
          )}
          <button type="button" onClick={save} className="brut-btn rim-button mt-4 min-h-12 px-6">
            Save {drafts.length} {drafts.length === 1 ? "entry" : "entries"}
          </button>
        </section>
      )}

      {showPlanForm ? (
        <form
          className="plate space-y-3 p-4 sm:p-6"
          onSubmit={(e) => {
            e.preventDefault();
            savePlan();
          }}
        >
          <h2 className="text-lg font-semibold text-onbg">How much money do you have?</h2>
          <p className="text-sm text-onbg-soft">We turn it into what you can spend each day, and tell you early if you will run short.</p>
          <div className="flex flex-wrap items-center gap-2 text-base text-onbg">
            <label htmlFor="plan-amount">I have &#8377;</label>
            <input
              id="plan-amount"
              inputMode="numeric"
              value={planAmount}
              onChange={(e) => setPlanAmount(digits(e.target.value))}
              placeholder="1800"
              className="lg-field min-h-11 w-28 px-3 text-base tabular-nums"
            />
            <label htmlFor="plan-days">for</label>
            <input
              id="plan-days"
              inputMode="numeric"
              value={planDays}
              onChange={(e) => setPlanDays(digits(e.target.value, 3))}
              placeholder="12"
              className="lg-field min-h-11 w-20 px-3 text-base tabular-nums"
            />
            <span>days</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" className="brut-btn rim-button min-h-12 px-6">
              Start from today
            </button>
            {editingPlan && (
              <button type="button" className="lg-chip min-h-12 rounded-full px-5 text-sm font-semibold" onClick={() => setEditingPlan(false)}>
                Cancel
              </button>
            )}
            {!plan && (
              <button type="button" className="lg-chip min-h-12 rounded-full px-5 text-sm font-semibold" onClick={() => loadPriyaWeek()}>
                Load Priya&apos;s week
              </button>
            )}
          </div>
        </form>
      ) : (
        p && (
          <section aria-label="Your money" className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
              <div className={`flex flex-col justify-between gap-3 rounded-[34px] border p-5 sm:col-span-5 ${planTone}`}>
                <span className="brut-tag brut-white w-fit">{p.ended ? "Plan over" : "Safe to spend today"}</span>
                {p.ended ? (
                  <p className="brut-headline text-xl">Your {p.days} days are up. Set a new plan.</p>
                ) : (
                  <>
                    <p className="brut-num text-5xl tabular-nums sm:text-6xl">{rupees(p.perDay)}</p>
                    <p className="text-sm font-semibold text-ink">
                      {p.todayLeft >= 0 ? `${rupees(p.todayLeft)} left of today's share` : `${rupees(-p.todayLeft)} over today's share`}
                      <span className="font-normal text-mute"> (spent {rupees(sum.today)} today)</span>
                    </p>
                  </>
                )}
              </div>
              <div className="flex flex-col justify-between gap-3 rounded-[34px] border border-line bg-paper p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:col-span-7">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="brut-tag brut-white">Your money</span>
                  {p.shortBy ? (
                    <span className="brut-tag brut-red">Short by {p.shortBy} {p.shortBy === 1 ? "day" : "days"}</span>
                  ) : p.lastsDays !== null && !p.ended ? (
                    <span className="brut-tag brut-lime">On track</span>
                  ) : null}
                </div>
                <p className="text-base leading-relaxed text-ink">
                  <strong className="tabular-nums">{rupees(Math.max(0, p.left))}</strong> left of {rupees(p.amount)}
                  {!p.ended && <>, {p.daysLeft} {p.daysLeft === 1 ? "day" : "days"} to go</>}.
                  {p.left < 0 && <> You are {rupees(-p.left)} over.</>}
                </p>
                <p className="text-sm text-mute">
                  {p.lastsDays === null
                    ? "Add a couple of days of spends and we'll show your pace."
                    : p.shortBy
                      ? `At ${rupees(p.avgPerDay)} a day your ${rupees(p.amount)} lasts ${p.lastsDays} days, ${p.shortBy} short of your ${p.days}.`
                      : `At ${rupees(p.avgPerDay)} a day, your money lasts all ${p.days} days.`}
                </p>
                <div className="flex flex-wrap gap-3 text-xs font-semibold">
                  <button type="button" className="min-h-9 underline underline-offset-2" onClick={() => { setPlanAmount(String(p.amount)); setPlanDays(String(p.days)); setEditingPlan(true); }}>
                    Change plan
                  </button>
                  <button type="button" className="min-h-9 underline underline-offset-2" onClick={() => clearPlan()}>
                    Remove plan
                  </button>
                </div>
              </div>
            </div>
          </section>
        )
      )}

      {entries.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
          <div className="mesh-caution rounded-[34px] border border-amber-200/80 p-5 sm:col-span-4">
            <span className="brut-tag brut-white">Today</span>
            <p className="brut-num mt-3 text-4xl tabular-nums">{rupees(sum.today)}</p>
          </div>
          <div className="rounded-[34px] border border-line bg-paper p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:col-span-8">
            <span className="brut-tag brut-white">Last 7 days</span>
            <p className="brut-num mt-3 text-4xl tabular-nums">{rupees(sum.week)}</p>
            {sum.income > 0 && <p className="mt-2 text-sm text-mute">Money in this week: {rupees(sum.income)}</p>}
          </div>
        </div>
      )}

      {sum.categories.length > 0 && (
        <section aria-labelledby="cat-heading" className="rounded-[34px] border border-line bg-paper p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <h2 id="cat-heading" className="text-lg font-medium tracking-tight text-ink">
            Where it went this week
          </h2>
          <ul className="mt-3 space-y-3">
            {sum.categories.map(([cat, amt]) => (
              <li key={cat}>
                <div className="flex justify-between text-sm font-semibold text-ink">
                  <span>{CATEGORY_LABEL[cat]}</span>
                  <span className="tabular-nums">{rupees(amt)}</span>
                </div>
                <div className="mt-1 h-3 rounded-[4px] border-[1.5px] border-[#12150f] bg-[#fffdf3]" role="presentation">
                  <div className="h-full bg-[#ffd93d]" style={{ width: `${Math.max(4, (amt / maxCat) * 100)}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(kept > 0 || caught.length > 0) && (
        <section aria-labelledby="kept-heading" className="mesh-safe rounded-[34px] border border-emerald-200/80 p-5">
          <h2 id="kept-heading" className="flex flex-wrap items-center gap-2 text-lg font-medium tracking-tight text-ink">
            <span className="brut-tag brut-lime">Money kept</span> by not buying and not scanning
          </h2>
          <ul className="mt-3 space-y-1.5 text-base text-ink">
            {kept > 0 && (
              <li>
                <strong className="tabular-nums">{rupees(kept)}</strong> saved by waiting, <Link href="/buy?view=wishlist" className="font-semibold underline underline-offset-2">see wishlist</Link>
              </li>
            )}
            {caught.length > 0 && (
              <li>
                <strong>{caught.length}</strong> scam {caught.length === 1 ? "QR" : "QRs"} checked and not scanned
                {caughtTotal > 0 && <>, which would have taken <strong className="tabular-nums">{rupees(caughtTotal)}</strong></>}
              </li>
            )}
          </ul>
        </section>
      )}

      {entries.length > 0 && (
        <section aria-labelledby="all-heading" className="rounded-[34px] border border-line bg-paper p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="all-heading" className="text-lg font-medium tracking-tight text-ink">
              All entries
            </h2>
            <div className="flex flex-wrap gap-2">
              {hasSample(entries) && (
                <button type="button" className="lg-chip min-h-10 rounded-full px-4 text-sm font-semibold" onClick={() => clearSample()}>
                  Clear sample
                </button>
              )}
              <button type="button" className="lg-chip min-h-10 rounded-full px-4 text-sm font-semibold" onClick={() => downloadCsv(entries)}>
                Download CSV
              </button>
            </div>
          </div>
          <ul className="mt-3 divide-y divide-black/10">
            {entries.slice(0, 50).map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-2 py-2 text-sm text-ink">
                <span className="min-w-0">
                  <span className="tabular-nums text-mute">{e.date === today ? "today" : e.date}</span> &middot; {e.item} &middot; {CATEGORY_LABEL[e.category]}
                  {e.demo && <span className="brut-tag brut-white ml-2 normal-case tracking-normal">sample</span>}
                </span>
                <span className="flex shrink-0 items-center gap-3">
                  <span className={`font-semibold tabular-nums ${e.kind === "income" ? "text-safe" : ""}`}>
                    {e.kind === "income" ? "+" : ""}
                    {rupees(e.amount)}
                  </span>
                  <button type="button" aria-label={`Delete ${e.item}`} className="min-h-9 px-1 text-xs underline underline-offset-2" onClick={() => deleteEntry(e.id)}>
                    Delete
                  </button>
                </span>
              </li>
            ))}
          </ul>
          {entries.length > 50 && <p className="mt-2 text-xs text-mute">Showing the latest 50. The CSV has all {entries.length}.</p>}
        </section>
      )}
    </div>
  );
}
