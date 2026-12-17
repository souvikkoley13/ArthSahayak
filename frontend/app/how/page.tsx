import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "How it works",
  description:
    "Three independent checks, one explainable score: a trained classifier scores it, rules verify it, and every flag points at the exact words.",
};

const STEPS = [
  {
    n: "01",
    title: "Read",
    body: "A trained classifier scores the whole message. A screenshot is read and translated by Gemini first, then scored the same way. Nothing is guessed from a vibe.",
    tag: "Text or screenshot",
  },
  {
    n: "02",
    title: "Verify",
    body: "Plain rules check hard facts: fees to join, pay that is too good, rushed deadlines, Telegram-only contact. The classifier only reaches \"likely a scam\" when at least one visible red flag backs it up, and every link's age is looked up.",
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
  { name: "Trained classifier", tag: "Main signal", note: "Scores the whole message from labelled scam and genuine examples. It is over-confident on genuine messages, so we calibrate it and cap it when nothing visible backs it up." },
  { name: "Rule engine", tag: "Explains", note: "11 red-flag patterns written as plain rules, so every hit is explainable and lands on the exact words." },
  { name: "Screenshot reading", tag: "Gemini", note: "Reads a screenshot and translates it to English, then the picture is scored like pasted text." },
  { name: "Domain age", tag: "Links", note: "Looks up every link. A website made last week adds risk." },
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
  { range: "0 – 34", label: "Looks safe", tone: "brut-lime", text: "No strong warning signs. Still confirm the company yourself before sharing details." },
  { range: "35 – 69", label: "Be careful", tone: "brut-yellow", text: "Some signs worth a second look. Verify through the company's own website, not the message." },
  { range: "70 – 100", label: "Likely a scam", tone: "brut-red", text: "Do not pay or reply. Report the number at cybercrime.gov.in." },
] as const;

const TOOLS = [
  {
    tag: "Check \u00B7 UPI QR",
    title: "Scan before you pay",
    body: "Point your phone at a QR someone sent. It is read on your phone, nothing is uploaded, and we say who it really pays, how much would leave your account and why it is a trap. A UPI QR can only send money, never receive it. We look for a filled-in amount, \u201Crefund\u201D or \u201Cprize\u201D in the note, a name that does not match the sender, AutoPay mandates and odd UPI handles.",
    href: "/check?mode=qr",
    cta: "Check a QR",
  },
  {
    tag: "Buy \u00B7 screenshot + wishlist",
    title: "Think first, then buy",
    body: "Drop a screenshot of any shopping page. Gemini reads the name, price and MRP; we compare the \u201C70% off\u201D with what the product usually sells for, call out a fake discount, and say whether to buy now or wait for a sale. Not sure? Park it in the wishlist for 48 days: each item says when its price is usually lowest, and what you drop counts as money kept. Price ranges are curated or estimated, never live prices.",
    href: "/buy",
    cta: "Before you buy",
  },
  {
    tag: "Diary \u00B7 budget",
    title: "Say it, we note it",
    body: "Type or speak in Hinglish, \u201Cchai 20, auto 60, kal recharge 299\u201D, or paste a bank SMS. Plain rules read most lines with no AI call; Gemini only helps with what the rules cannot. Tell it how much money you have for how many days and see what is safe to spend today. Saved only on your phone.",
    href: "/diary",
    cta: "Open the diary",
  },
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
          A trained model and plain rules, not a chatbot. If the classifier cannot load, the rules and the link check still answer, and the app says so.
        </p>
      </header>

      <ol className="grid gap-4 sm:grid-cols-3">
        {STEPS.map((s, i) => (
          <li key={s.n} className="plate wipe flex flex-col p-[clamp(1.1rem,3.2svh,1.9rem)]" style={delay(80 + i * 90)}>
            <span className="brut-tag brut-pop brut-white w-fit tabular-nums">{s.n}</span>
            <h2 className="mt-2 text-[clamp(1.5rem,4.2svh,1.95rem)] font-light tracking-tight text-onbg">{s.title}</h2>
            <p className="mt-2 flex-1 text-[clamp(0.8rem,1.95svh,0.95rem)] leading-relaxed text-onbg-soft">{s.body}</p>
            <span className="brut-tag brut-white mt-[clamp(0.6rem,2svh,1.25rem)] w-fit normal-case tracking-normal">
              {s.tag}
            </span>
          </li>
        ))}
      </ol>

      {/* ---- below the first screen: the details ---- */}
      <section className="rise pt-[clamp(2rem,9svh,5rem)]" aria-labelledby="signals-h" style={delay(200)}>
        <h2 id="signals-h" className="display text-[clamp(1.8rem,5vw,3rem)] text-onbg">Four signals, blended</h2>
        <p className="mt-3 max-w-2xl leading-relaxed text-onbg-soft">
          No single check decides alone. The classifier is the main voice; the rules and the link lookup keep it honest and keep
          working if the classifier is unavailable.
        </p>
        <ul className="mt-6 grid gap-4 sm:grid-cols-2">
          {SIGNALS.map((s) => (
            <li key={s.name} className="plate p-5 sm:p-6">
              <span className="brut-tag brut-white">{s.tag}</span>
              <h3 className="mt-3 text-xl font-light text-onbg">{s.name}</h3>
              <p className="mt-2 text-[0.95rem] leading-relaxed text-onbg-soft">{s.note}</p>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-sm text-onbg-soft">
          Blend: the calibrated classifier and the rule score combine (either can raise the score), the classifier is capped when no rule fires, plus a bump for brand-new domains.
        </p>
      </section>

      <section aria-labelledby="flags-h" className="pt-[clamp(1.5rem,6svh,4rem)]">
        <h2 id="flags-h" className="display text-[clamp(1.8rem,5vw,3rem)] text-onbg">The 11 red flags</h2>
        <p className="mt-3 max-w-2xl leading-relaxed text-onbg-soft">
          Each one is highlighted on the exact words that triggered it, with a one-line reason you can read in English or Hinglish.
        </p>
        <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {FLAGS.map(([title, why], i) => (
            <li key={title} className="rounded-[24px] border border-line bg-paper p-4">
              <div className="flex items-center gap-2.5">
                <span className="brut-tag brut-red !size-7 shrink-0 justify-center !px-0 !py-0 text-xs tabular-nums">
                  {i + 1}
                </span>
                <h3 className="text-base font-semibold text-ink">{title}</h3>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-mute">{why}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="bands-h" className="pt-[clamp(1.5rem,6svh,4rem)]">
        <h2 id="bands-h" className="display text-[clamp(1.8rem,5vw,3rem)] text-onbg">What the score means</h2>
        <ul className="mt-6 grid gap-4 sm:grid-cols-3">
          {BANDS.map((b) => (
            <li key={b.range} className="plate p-5 sm:p-6">
              <span className={`brut-stamp ${b.tone}`}>{b.range}</span>
              <h3 className="mt-4 text-2xl font-light text-onbg">{b.label}</h3>
              <p className="mt-2 text-[0.95rem] leading-relaxed text-onbg-soft">{b.text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="tools-h" className="pt-[clamp(1.5rem,6svh,4rem)]">
        <h2 id="tools-h" className="display text-[clamp(1.8rem,5vw,3rem)] text-onbg">Beyond messages</h2>
        <p className="mt-3 max-w-2xl leading-relaxed text-onbg-soft">
          Students lose money in more ways than one fake job. Three more tools, same rule: explain every call, never pretend to be sure.
        </p>
        <ul className="mt-6 grid gap-4 lg:grid-cols-3">
          {TOOLS.map((t) => (
            <li key={t.title} className="plate flex flex-col p-5 sm:p-6">
              <span className="brut-tag brut-white w-fit normal-case tracking-normal">{t.tag}</span>
              <h3 className="mt-3 text-xl font-light text-onbg">{t.title}</h3>
              <p className="mt-2 flex-1 text-[0.95rem] leading-relaxed text-onbg-soft">{t.body}</p>
              <Link href={t.href} className="lg-chip mt-4 inline-flex min-h-11 w-fit items-center rounded-full px-5 text-sm font-semibold">
                {t.cta}
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-sm text-onbg-soft">
          <span className="brut-tag brut-white mr-2">Limits</span>
          What we are upfront about: the dataset is synthetic, rules are patterns that can miss new wording, WHOIS can fail, and
          English plus Hinglish only. We cannot see who really owns a UPI ID, and a QR check is a heuristic, not proof. A low score
          is a signal, never a guarantee.
        </p>
      </section>

      <div className="flex flex-wrap gap-3 pt-[clamp(1rem,4svh,2.5rem)]">
        <Link
          href="/check?demo=priya"
          data-spec
          suppressHydrationWarning
          className="brut-btn rim-button min-h-12 px-7"
        >
          Try the demo student
        </Link>
        <Link
          href="/check"
          data-spec
          suppressHydrationWarning
          className="lg-chip rim-button inline-flex min-h-12 items-center rounded-full px-7 text-sm font-semibold"
        >
          Check a message
        </Link>
        <Link
          href="/buy"
          data-spec
          suppressHydrationWarning
          className="lg-chip rim-button inline-flex min-h-12 items-center rounded-full px-7 text-sm font-semibold"
        >
          Before you buy
        </Link>
        <Link
          href="/diary"
          data-spec
          suppressHydrationWarning
          className="lg-chip rim-button inline-flex min-h-12 items-center rounded-full px-7 text-sm font-semibold"
        >
          Money diary
        </Link>
      </div>
    </div>
  );
}
