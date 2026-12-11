import Link from "next/link";
import { PRIYA } from "@/lib/demo";

const VALUE_PROPS = [
  {
    step: "01",
    title: "Spot scams in seconds",
    body: "Paste a message or upload a screenshot. We highlight the exact phrases that look suspicious.",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="size-5 text-ink" aria-hidden="true">
        <path
          d="M12 3L4 6.5V11.5C4 16.5 7.4 20.9 12 22C16.6 20.9 20 16.5 20 11.5V6.5L12 3Z"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <path
          d="M9.5 12.2L11.2 13.9L14.8 10.3"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    step: "02",
    title: "Explained in your language",
    body: "Get plain-English or Hinglish explanations, so you know why something is risky.",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="size-5 text-ink" aria-hidden="true">
        <path
          d="M4 6.5C4 5.4 4.9 4.5 6 4.5H18C19.1 4.5 20 5.4 20 6.5V14.5C20 15.6 19.1 16.5 18 16.5H9L5 20V16.5H6C4.9 16.5 4 15.6 4 14.5V6.5Z"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <path d="M8 9.5H16M8 12.5H13" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    step: "03",
    title: "Spend smarter",
    body: "Before you buy, see cheaper picks and student perks that can save you real money.",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="size-5 text-ink" aria-hidden="true">
        <path
          d="M6 7.5H19L17.6 14.5C17.4 15.4 16.6 16 15.7 16H9.2C8.3 16 7.5 15.4 7.3 14.5L5.6 5.5H3.5"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="9.5" cy="19.5" r="1.25" fill="currentColor" />
        <circle cx="16" cy="19.5" r="1.25" fill="currentColor" />
      </svg>
    ),
  },
];

export default function HomePage() {
  return (
    <div className="space-y-8 sm:space-y-10">
      <section className="mx-auto max-w-2xl pt-2 text-center sm:pt-4">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-paper px-3.5 py-1 text-xs font-medium text-mute shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <span className="size-1.5 rounded-full bg-safe" aria-hidden="true" />
          Built for students · Free &amp; private
        </span>
        <h1 className="mt-4 text-3xl font-medium tracking-tight text-ink sm:text-5xl sm:leading-[1.1]">
          Don&apos;t pay to get a job. Check first.
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-mute sm:text-lg">
          ArthSahayak helps students catch scam offers and avoid overspending, before any money leaves their account.
        </p>
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          <Link
            href="/check?demo=priya"
            className="inline-flex min-h-12 items-center justify-center rounded-full bg-ink px-6 text-base font-semibold text-white transition hover:bg-ink/85"
          >
            Try the demo student
          </Link>
          <Link
            href="/check"
            className="inline-flex min-h-12 items-center justify-center rounded-full border border-line bg-paper px-6 text-base font-semibold text-ink shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition hover:bg-slate-50"
          >
            Check my own message
          </Link>
        </div>
      </section>

      <section
        aria-labelledby="priya-heading"
        className="mesh-caution rounded-3xl border border-amber-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="priya-heading" className="text-lg font-medium tracking-tight text-ink">
            Meet {PRIYA.name}
          </h2>
          <span className="inline-flex items-center rounded-full border border-amber-200 bg-white/80 px-3 py-0.5 text-xs font-semibold text-caution">
            Demo scenario
          </span>
        </div>
        <p className="mt-2 text-base text-mute">{PRIYA.context}</p>
        <blockquote className="mt-4 break-words rounded-2xl border border-line/80 bg-white/90 p-4 text-sm leading-relaxed text-ink">
          &ldquo;{PRIYA.scam}&rdquo;
        </blockquote>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium text-mute">
            Would you pay that fee? See how ArthSahayak reads this message.
          </p>
          <Link
            href="/check?demo=priya"
            className="inline-flex min-h-11 items-center text-sm font-semibold text-ink underline decoration-line underline-offset-4 hover:decoration-ink"
          >
            Run Priya&apos;s check →
          </Link>
        </div>
      </section>

      <section aria-label="What you get">
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {VALUE_PROPS.map((v) => (
            <li
              key={v.title}
              className="flex flex-col rounded-3xl border border-line bg-paper p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex size-10 items-center justify-center rounded-2xl border border-line bg-soft">
                  {v.icon}
                </span>
                <span className="text-xs font-semibold tabular-nums text-mute">{v.step}</span>
              </div>
              <h3 className="mt-4 text-base font-semibold tracking-tight text-ink">{v.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-mute">{v.body}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
