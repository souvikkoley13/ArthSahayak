import type { BuyResponse } from "@/lib/api";

type Pick = BuyResponse["picks"][number];

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

function safeHref(url: string): string | undefined {
  return /^https?:\/\//i.test(url) ? url : undefined;
}

interface Props {
  picks: Pick[];
  /** The price the student was originally going to pay. */
  originalPrice: number;
}

export default function PickCards({ picks, originalPrice }: Props) {
  if (picks.length === 0) {
    return (
      <p className="rounded-[24px] border border-line bg-paper p-5 text-base text-mute shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        No ready-made picks for this one yet. The budget searches below show what fits.
      </p>
    );
  }

  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {picks.map((p) => {
        const saves = originalPrice - p.price;
        const href = safeHref(p.url);
        return (
          <li
            key={`${p.name}-${p.url}`}
            className="flex flex-col rounded-[24px] border border-line bg-paper p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h3 className="text-base font-semibold tracking-tight text-ink">{p.name}</h3>
              {p.source === "ai" && <span className="brut-tag brut-white shrink-0">AI pick</span>}
              {p.source === "live" && <span className="brut-tag brut-lime shrink-0">Verified</span>}
            </div>
            <div className="mt-2 flex flex-wrap items-baseline gap-2">
              <p className="brut-num text-3xl tabular-nums">
                {p.approx && <span aria-label="about">≈</span>}
                {rupees(p.price)}
              </p>
              {saves > 0 && (
                <span className="brut-tag brut-lime tabular-nums normal-case tracking-normal">Saves {rupees(saves)}</span>
              )}
            </div>
            <p className="mt-2.5 flex-1 text-sm leading-relaxed text-mute">{p.why}</p>
            {href && (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="brut-btn brut-yellow mt-4 w-fit"
              >
                {p.source === "ai" ? "Find it on Amazon" : `View ${p.name}`} →
                <span className="sr-only"> {p.source === "ai" ? p.name : ""} (opens in a new tab)</span>
              </a>
            )}
          </li>
        );
      })}
    </ul>
  );
}
