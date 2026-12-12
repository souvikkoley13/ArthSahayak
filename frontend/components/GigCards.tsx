import type { AnalyzeResponse } from "@/lib/api";

type Alternative = AnalyzeResponse["alternatives"][number];

function safeHref(url: string): string | undefined {
  return /^https?:\/\//i.test(url) ? url : undefined;
}

export default function GigCards({ alternatives }: { alternatives: Alternative[] }) {
  if (alternatives.length === 0) return null;

  return (
    <section aria-labelledby="gigs-heading">
      <div className="mb-3">
        <h2 id="gigs-heading" className="text-xl font-normal tracking-tight text-onbg">
          Safer ways to earn
        </h2>
        <p className="mt-0.5 text-sm text-onbg-soft">Real options that never ask you to pay first.</p>
      </div>
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {alternatives.map((alt) => {
          const href = safeHref(alt.url);
          const body = (
            <div className="flex h-full flex-col">
              <span className="block text-base font-semibold tracking-tight text-ink">{alt.title}</span>
              <span className="mt-2 inline-flex w-fit items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-safe">
                {alt.pay}
              </span>
              <span className="mt-2.5 flex-1 text-sm leading-relaxed text-mute">{alt.why}</span>
              {href && (
                <span className="mt-4 inline-flex items-center text-sm font-semibold text-ink">
                  Open <span className="sr-only">{alt.title} </span>(new tab) →
                </span>
              )}
            </div>
          );
          return (
            <li key={`${alt.title}-${alt.url}`}>
              {href ? (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block h-full min-h-12 rounded-[24px] border border-line bg-paper p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition hover:border-ink/40"
                >
                  {body}
                </a>
              ) : (
                <div className="h-full rounded-[24px] border border-line bg-paper p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                  {body}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
