import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "How it works",
  description:
    "Three independent checks, one explainable score: AI reads it, rules verify it, and every flag points at the exact words.",
};

const STEPS = [
  {
    n: "01",
    title: "Read",
    body: "An AI model reads your message or screenshot and quotes the exact lines that look wrong. Nothing is guessed from a vibe.",
    tag: "Text or screenshot",
  },
  {
    n: "02",
    title: "Verify",
    body: "Plain rules check hard facts: fees to join, pay that is too good, rushed deadlines, Telegram-only contact. A small model trained on our own data gives a second opinion, and every link's age is looked up.",
    tag: "11 red-flag types",
  },
  {
    n: "03",
    title: "Explain",
    body: "One score from 0 to 100, every flag tied to the words that caused it, in English or Hinglish, and a safer option instead of just a no.",
    tag: "0–34 safe · 35–69 caution · 70+ scam",
  },
] as const;

const SIGNALS = [
  { name: "AI reading", note: "The main signal. Reads text and screenshots and quotes the suspicious phrases." },
  { name: "Rule engine", note: "11 red-flag patterns written as plain rules, so every hit is explainable." },
  { name: "Learned model", note: "Logistic regression trained on 1,000 labelled English and Hinglish messages." },
  { name: "Domain age", note: "Looks up every link. A website made last week adds risk." },
] as const;

const FLAGS = [
  ["Asks for money upfront", "Real jobs never charge a fee to join."],
  ["Pay that is too good", "Rs 2,500 a day for liking videos is not a job."],
  ["Chat off-platform", "Telegram-only recruiters avoid being traced."],
  ["Pressure to act fast", "“Only 10 seats left” is a pressure trick."],
  ["Suspicious UPI request", "A collect request takes money, it never gives it."],
  ["Shortened link", "Hides the real website behind a short URL."],
  ["Look-alike link", "A near-copy of a real brand's address."],
  ["No interview", "Hired instantly with no screening is a warning sign."],
  ["Paid-task scam", "Like, rate or review for cash, then pay to unlock."],
  ["Impersonation", "Pretends to be a company, bank or recruiter."],
  ["Asks for personal details", "Aadhaar, PAN or bank details up front."],
] as const;

const BANDS = [
  { range: "0 – 34", label: "Looks safe", tone: "#8fbf6a", text: "No strong warning signs. Still confirm the company yourself before sharing details." },
  { range: "35 – 69", label: "Be careful", tone: "#e0b85a", text: "Some signs worth a second look. Verify through the company's own website, not the message." },
  { range: "70 – 100", label: "Likely a scam", tone: "#d96a5a", text: "Do not pay or reply. Report the number at cybercrime.gov.in." },
] as const;

const delay = (ms: number) => ({ ["--d" as string]: `${ms}ms` });

export default function HowPage() {
  return (
    <div className="fit-stack">
      <header className="rise max-w-3xl">
        <h1 className="display display-fit text-onbg">
          Three checks.
          <br />
          One honest score.
        </h1>
        <p className="fit-lede max-w-xl leading-relaxed text-onbg-soft">
          AI and rules, not a chatbot. If the AI is down, the rules and the trained model still answer, and the app says so.
        </p>
      </header>

      <ol className="grid gap-4 sm:grid-cols-3">
        {STEPS.map((s, i) => (
          <li key={s.n} className="plate wipe flex flex-col p-[clamp(1.1rem,3.2svh,1.9rem)]" style={delay(80 + i * 90)}>
            <span className="text-sm tracking-[0.2em] text-[#8fbf6a]">{s.n}</span>
            <h2 className="mt-2 text-[clamp(1.5rem,4.2svh,1.95rem)] font-light tracking-tight text-onbg">{s.title}</h2>
            <p className="mt-2 flex-1 text-[clamp(0.8rem,1.95svh,0.95rem)] leading-relaxed text-onbg-soft">{s.body}</p>
            <span className="mt-[clamp(0.6rem,2svh,1.25rem)] inline-flex w-fit rounded-full border border-white/15 bg-white/[0.07] px-3 py-1 text-xs font-medium text-onbg">
              {s.tag}
            </span>
          </li>
        ))}
      </ol>

      {/* ---- below the first screen: the details ---- */}
      <section className="rise pt-[clamp(2rem,9svh,5rem)]" aria-labelledby="signals-h" style={delay(200)}>
        <h2 id="signals-h" className="display text-[clamp(1.8rem,5vw,3rem)] text-onbg">Four signals, blended</h2>
        <p className="mt-3 max-w-2xl leading-relaxed text-onbg-soft">
          No single check decides alone. The AI is the main voice; the rules, the trained model and the link lookup keep it honest and
          keep working when the AI is unavailable.
        </p>
        <ul className="mt-6 grid gap-4 sm:grid-cols-2">
          {SIGNALS.map((s) => (
            <li key={s.name} className="plate p-5 sm:p-6">
              <h3 className="text-xl font-light text-onbg">{s.name}</h3>
              <p className="mt-2 text-[0.95rem] leading-relaxed text-onbg-soft">{s.note}</p>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-sm text-onbg-soft">
          Blend: 70% AI + 30% rules, then 30% learned model, plus a bump for brand-new domains.
        </p>
      </section>

      <section aria-labelledby="flags-h" className="pt-[clamp(1.5rem,6svh,4rem)]">
        <h2 id="flags-h" className="display text-[clamp(1.8rem,5vw,3rem)] text-onbg">The 11 red flags</h2>
        <p className="mt-3 max-w-2xl leading-relaxed text-onbg-soft">
          Each one is highlighted on the exact words that triggered it, with a one-line reason you can read in English or Hinglish.
        </p>
        <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {FLAGS.map(([title, why]) => (
            <li key={title} className="rounded-[24px] border border-white/10 bg-[rgba(22,27,19,0.78)] p-4 backdrop-blur-sm">
              <h3 className="text-base font-medium text-onbg">{title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-onbg-soft">{why}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="bands-h" className="pt-[clamp(1.5rem,6svh,4rem)]">
        <h2 id="bands-h" className="display text-[clamp(1.8rem,5vw,3rem)] text-onbg">What the score means</h2>
        <ul className="mt-6 grid gap-4 sm:grid-cols-3">
          {BANDS.map((b) => (
            <li key={b.range} className="plate p-5 sm:p-6">
              <span className="inline-block h-2 w-10 rounded-full" style={{ background: b.tone }} />
              <p className="mt-4 text-sm tracking-[0.18em] text-onbg-soft">{b.range}</p>
              <h3 className="mt-1 text-2xl font-light text-onbg">{b.label}</h3>
              <p className="mt-2 text-[0.95rem] leading-relaxed text-onbg-soft">{b.text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="buy-h" className="pt-[clamp(1.5rem,6svh,4rem)]">
        <h2 id="buy-h" className="display text-[clamp(1.8rem,5vw,3rem)] text-onbg">Before you buy, too</h2>
        <div className="plate mt-6 p-6 sm:p-8">
          <p className="max-w-2xl leading-relaxed text-onbg-soft">
            Tell us what you are about to buy and the price. We show cheaper picks and student perks, and translate the price into
            something real: how many canteen lunches it costs you.
          </p>
          <p className="mt-4 text-sm text-onbg-soft">
            Limits we are upfront about: the dataset is synthetic, rules are patterns that can miss new wording, WHOIS can fail, and
            English plus Hinglish only. A low score is a signal, never a guarantee.
          </p>
        </div>
      </section>

      <div className="flex flex-wrap gap-3 pt-[clamp(1rem,4svh,2.5rem)]">
        <Link
          href="/check?demo=priya"
          data-spec
          suppressHydrationWarning
          className="rim-button inline-flex min-h-12 items-center rounded-full bg-paper px-7 text-sm font-semibold text-ink shadow-[0_10px_30px_rgba(10,14,8,0.35)] transition hover:bg-white"
        >
          Try the demo student
        </Link>
        <Link
          href="/check"
          data-spec
          suppressHydrationWarning
          className="rim-button inline-flex min-h-12 items-center rounded-full border border-white/20 bg-white/[0.07] px-7 text-sm font-semibold text-onbg transition hover:bg-white/15"
        >
          Check a message
        </Link>
        <Link
          href="/buy"
          data-spec
          suppressHydrationWarning
          className="rim-button inline-flex min-h-12 items-center rounded-full border border-white/20 bg-white/[0.07] px-7 text-sm font-semibold text-onbg transition hover:bg-white/15"
        >
          Before you buy
        </Link>
      </div>
    </div>
  );
}
