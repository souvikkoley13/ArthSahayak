import type { BuyResponse } from "@/lib/api";

const rupees = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const safeHref = (url: string) => (/^https:\/\//i.test(url) ? url : undefined);

const VERDICT_STYLE: Record<NonNullable<BuyResponse["price_check"]>["verdict"], { mesh: string; border: string; tag: string }> = {
  robbery: { mesh: "mesh-scam", border: "border-rose-200/80", tag: "brut-red" },
  overpriced: { mesh: "mesh-scam", border: "border-rose-200/80", tag: "brut-red" },
  too_good: { mesh: "mesh-scam", border: "border-rose-200/80", tag: "brut-red" },
  high: { mesh: "mesh-caution", border: "border-amber-200/80", tag: "brut-yellow" },
  fair: { mesh: "mesh-safe", border: "border-emerald-200/80", tag: "brut-lime" },
  good: { mesh: "mesh-safe", border: "border-emerald-200/80", tag: "brut-lime" },
};

const ACTION_LABEL: Record<NonNullable<BuyResponse["advice"]>["action"], { text: string; tag: string }> = {
  skip: { text: "Skip", tag: "brut-red" },
  careful: { text: "Careful", tag: "brut-red" },
  buy_now: { text: "Buy soon", tag: "brut-lime" },
  wait: { text: "Wait", tag: "brut-yellow" },
  ok: { text: "Fine", tag: "brut-lime" },
  unknown: { text: "Compare", tag: "brut-white" },
};

const DISCOUNT_STYLE: Record<NonNullable<BuyResponse["discount_check"]>["verdict"], { mesh: string; border: string; tag: string; label: string }> = {
  inflated: { mesh: "mesh-scam", border: "border-rose-200/80", tag: "brut-red", label: "Fake discount" },
  real: { mesh: "mesh-safe", border: "border-emerald-200/80", tag: "brut-lime", label: "Real discount" },
  fair: { mesh: "mesh-safe", border: "border-emerald-200/80", tag: "brut-lime", label: "Normal discount" },
  unknown: { mesh: "mesh-caution", border: "border-amber-200/80", tag: "brut-yellow", label: "Check this discount" },
};

/** "70% off" on a product page, compared with what the product usually sells for. Only shown when a screenshot had an MRP. */
export function DiscountCheck({ check }: { check?: BuyResponse["discount_check"] }) {
  if (!check) return null;
  const style = DISCOUNT_STYLE[check.verdict];
  return (
    <section
      aria-labelledby="discount-heading"
      className={`${style.mesh} rounded-[34px] border ${style.border} p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-6`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className={`brut-tag ${style.tag}`}>{style.label}</span>
        {check.source === "ai" && <span className="brut-tag brut-white normal-case tracking-normal">Estimated usual price</span>}
      </div>
      <div className="mt-4 grid grid-cols-1 items-center gap-4 sm:grid-cols-[auto_1fr] sm:gap-6">
        <div className="flex items-end gap-4" aria-hidden="true">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-ink/70">Page says</p>
            <p className="brut-num text-4xl tabular-nums">{check.claimed_pct}%</p>
            <p className="text-sm tabular-nums text-ink/70 line-through">{rupees(check.mrp)}</p>
          </div>
          {check.real_pct != null && (
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-ink/70">Really</p>
              <p className="brut-num text-4xl tabular-nums">{check.real_pct > 0 ? `${check.real_pct}%` : "0%"}</p>
              {check.typical != null && <p className="text-sm tabular-nums text-ink/70">vs {rupees(check.typical)}</p>}
            </div>
          )}
        </div>
        <div>
          <h2 id="discount-heading" className="brut-headline text-2xl sm:text-3xl">
            {check.headline}
          </h2>
          <p className="mt-2 text-base leading-relaxed text-ink">{check.detail}</p>
        </div>
      </div>
    </section>
  );
}

/** The verdict on the price the student typed, plus a wait-or-buy call. Shown first: it is the answer. */
export function PriceVerdict({ check, advice }: { check?: BuyResponse["price_check"]; advice?: BuyResponse["advice"] }) {
  if (!check && (!advice || advice.action === "unknown")) return null;
  const style = check ? VERDICT_STYLE[check.verdict] : { mesh: "mesh-caution", border: "border-amber-200/80", tag: "brut-white" };
  const action = advice ? ACTION_LABEL[advice.action] : null;
  return (
    <section
      aria-labelledby="verdict-heading"
      className={`${style.mesh} rounded-[34px] border ${style.border} p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-6`}
    >
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        {check && (
          <div>
            <span className="brut-tag brut-white">Price check</span>
            <h2 id="verdict-heading" className="brut-headline mt-3 text-2xl sm:text-3xl">
              {check.headline}
            </h2>
            <p className="mt-2 text-base leading-relaxed text-ink">{check.detail}</p>
          </div>
        )}
        {advice && action && (
          <div className={check ? "sm:border-l sm:border-ink/10 sm:pl-5" : "sm:col-span-2"}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="brut-tag brut-white">Best time to buy</span>
              <span className={`brut-tag ${action.tag}`}>{action.text}</span>
            </div>
            <h2 id={check ? undefined : "verdict-heading"} className="brut-headline mt-3 text-xl sm:text-2xl">
              {advice.headline}
            </h2>
            <p className="mt-2 text-base leading-relaxed text-ink">{advice.detail}</p>
          </div>
        )}
      </div>
    </section>
  );
}

/** Six indicative monthly points as a small line chart, with the lowest month marked. */
export function TrendCard({ trend }: { trend?: BuyResponse["trend"] }) {
  if (!trend || trend.points.length < 2) return null;
  const W = 320;
  const H = 96;
  const padX = 18;
  const padTop = 14;
  const padBottom = 26;
  const prices = trend.points.map((p) => p.price);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const span = max - min || 1;
  const x = (i: number) => padX + (i * (W - 2 * padX)) / (trend.points.length - 1);
  const y = (v: number) => padTop + (1 - (v - min) / span) * (H - padTop - padBottom);
  const line = trend.points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.price).toFixed(1)}`).join(" ");
  const lowIndex = trend.points.findIndex((p) => p.label === trend.lowest.label && p.price === trend.lowest.price);
  const now = trend.points[trend.points.length - 1];
  const arrow = trend.direction === "rising" ? "↑" : trend.direction === "falling" ? "↓" : "→";
  const dirText =
    trend.direction === "rising" ? "Rising" : trend.direction === "falling" ? "Falling" : "Steady";
  const dirTag = trend.direction === "rising" ? "brut-red" : trend.direction === "falling" ? "brut-lime" : "brut-white";
  const wasCheaper = now.price > trend.lowest.price * 1.03;

  return (
    <section
      aria-labelledby="trend-heading"
      className="rounded-[34px] border border-line bg-paper p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-6"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="trend-heading" className="text-lg font-medium tracking-tight text-ink">
          Price over the last 6 months
        </h2>
        <span className={`brut-tag ${dirTag}`}>
          {arrow} {dirText}
        </span>
        <span className="brut-tag brut-white normal-case tracking-normal">Indicative</span>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-4 h-auto w-full max-w-xl text-ink"
        role="img"
        aria-label={`Usual price by month: ${trend.points.map((p) => `${p.label} ${rupees(p.price)}`).join(", ")}`}
      >
        <path d={line} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {trend.points.map((p, i) => {
          const isNow = i === trend.points.length - 1;
          const isLow = i === lowIndex && wasCheaper;
          return (
            <g key={p.label}>
              <circle
                cx={x(i)}
                cy={y(p.price)}
                r={isNow || isLow ? 5.5 : 3.5}
                fill={isNow ? "#1a1a14" : isLow ? "#b7e84a" : "#f4f1e6"}
                stroke="#1a1a14"
                strokeWidth="2"
              />
              <text x={x(i)} y={H - 8} textAnchor="middle" fontSize="10" fill="currentColor" opacity={isNow ? 1 : 0.6}>
                {p.label}
              </text>
            </g>
          );
        })}
      </svg>

      <ul className="mt-2 space-y-1.5 text-base leading-relaxed text-ink">
        <li>
          Usually about <strong>{rupees(now.price)}</strong> now.
          {wasCheaper && (
            <>
              {" "}
              It was <strong>{rupees(trend.lowest.price)}</strong> in {trend.lowest.label}, about{" "}
              {Math.round((100 * (now.price - trend.lowest.price)) / now.price)}% less.
            </>
          )}
        </li>
        {trend.next_sale && (
          <li>
            Next big sale: {trend.next_sale.name},{" "}
            {trend.next_sale.on_now ? "likely on right now." : `usually about ${trend.next_sale.in_days} days away.`}
          </li>
        )}
      </ul>
      <p className="mt-3 text-sm text-mute">{trend.basis}. Dates of sales move a little every year.</p>
    </section>
  );
}

/** Where else to check the same product: verified live prices first, then search links to legit retailers. */
export function StoreLinks({ stores }: { stores?: BuyResponse["stores"] }) {
  if (!stores || stores.length === 0) return null;
  return (
    <section aria-labelledby="stores-heading">
      <h2 id="stores-heading" className="mb-1 text-xl font-normal tracking-tight text-onbg">
        Check the same item on trusted stores
      </h2>
      <p className="mb-3 text-sm text-onbg-soft">Established retailers only. Always compare the final price at checkout.</p>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {stores.map((s) => {
          const href = safeHref(s.url);
          return (
            <li
              key={`${s.store}-${s.kind}`}
              className="flex flex-col justify-between rounded-[24px] border border-line bg-paper p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-semibold tracking-tight text-ink">{s.store}</h3>
                  {s.kind === "verified" && <span className="brut-tag brut-lime">Verified price</span>}
                </div>
                {s.price != null && <p className="brut-num mt-1 text-2xl tabular-nums">{rupees(s.price)}</p>}
                <p className="mt-1 text-sm text-mute">{s.note}</p>
              </div>
              {href && (
                <a href={href} target="_blank" rel="noopener noreferrer" className="brut-btn brut-yellow mt-3 w-fit">
                  {s.kind === "verified" ? "Open listing" : "Search"} →
                  <span className="sr-only"> on {s.store} (opens in a new tab)</span>
                </a>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** What we understood the product to be, and whether the same item is sold for less. */
export function SameItemNote({
  understood,
  sameItem,
}: {
  understood?: BuyResponse["understood"];
  sameItem?: BuyResponse["same_item"];
}) {
  if (!understood && !sameItem) return null;
  const tag =
    sameItem?.status === "cheaper" ? { text: "Cheaper elsewhere", cls: "brut-yellow" } : { text: "Same item", cls: "brut-white" };
  return (
    <section
      aria-label="This exact item"
      className="rounded-[34px] border border-line bg-paper p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-6"
    >
      {understood && (
        <p className="text-sm text-mute">
          We read this as{" "}
          <strong className="font-semibold text-ink">{understood.name}</strong>
          {understood.category ? <> · {understood.category}</> : null}
        </p>
      )}
      {sameItem && (
        <div className="mt-3 flex flex-col items-start gap-2 sm:flex-row sm:gap-3">
          <span className={`brut-tag ${tag.cls} shrink-0`}>{tag.text}</span>
          <p className="text-base leading-relaxed text-ink">{sameItem.text}</p>
        </div>
      )}
    </section>
  );
}

/** "Best <thing> under ₹X" searches on the two biggest stores: always somewhere useful to go. */
export function BudgetLinks({ links }: { links?: BuyResponse["budget_links"] }) {
  if (!links || links.length === 0) return null;
  return (
    <section aria-labelledby="budget-heading" className="rounded-[34px] border border-line bg-paper p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:p-6">
      <h2 id="budget-heading" className="text-lg font-medium tracking-tight text-ink">
        {links[0].label}
      </h2>
      <p className="mt-1 text-sm text-mute">Opens the store&apos;s own search, already limited to your price.</p>
      <div className="mt-4 flex flex-wrap gap-3">
        {links.map((l) => {
          const href = safeHref(l.url);
          return href ? (
            <a key={l.store} href={href} target="_blank" rel="noopener noreferrer" className="brut-btn brut-yellow w-fit">
              {l.store} →<span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : null;
        })}
      </div>
    </section>
  );
}
