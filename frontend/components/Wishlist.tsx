"use client";

import { useEffect, useState } from "react";
import { ApiError, beforeYouBuy } from "@/lib/api";
import {
  bestTime, downloadIcs, markWish, priceMove, removeWish, savedByWaiting, statusOf, timeLeft, updatePrice, wishStore,
  type WishItem,
} from "@/lib/wishlist";

const rupees = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const TONE = { red: "brut-red", yellow: "brut-yellow", lime: "brut-lime", white: "brut-white" } as const;

interface Props {
  /** Back to "Check a purchase". */
  onCheck: () => void;
}

/* The wishlist view inside Buy: items wait 48 days, each with a "best time to buy" call and when the price is usually lowest, saved from the check
   (price engine + next big sale). There is no live price tracking; "Update price" re-runs the check on a price the
   student types, so the advice and "how the price moved" come from the same engine as the first check. */
export default function Wishlist({ onCheck }: Props) {
  const items = wishStore.useValue();
  const [now, setNow] = useState(() => Date.now());
  const [editing, setEditing] = useState<string | null>(null);
  const [newPrice, setNewPrice] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ id: string; text: string } | null>(null);

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 15_000); // countdowns tick and items turn ready
    return () => window.clearInterval(t);
  }, []);

  const saved = savedByWaiting(items);
  const open = items.filter((it) => !it.done);
  const closed = items.filter((it) => it.done);

  async function recheck(it: WishItem) {
    const price = Number(newPrice);
    if (!Number.isFinite(price) || price <= 0) {
      setProblem({ id: it.id, text: "Type today's price in rupees." });
      return;
    }
    setBusy(it.id);
    setProblem(null);
    try {
      const res = await beforeYouBuy({ product: it.name, price, ...(it.mrp ? { mrp: it.mrp } : {}) });
      updatePrice(it.id, price, res);
      setEditing(null);
      setNewPrice("");
    } catch (e) {
      // Offline or the API is busy: still remember the price, keep the old advice.
      updatePrice(it.id, price);
      setProblem({
        id: it.id,
        text: e instanceof ApiError ? `${e.message} We saved the new price, but the advice is the old one.` : "We saved the new price.",
      });
      setEditing(null);
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
        <div className="mesh-safe flex flex-col justify-between gap-3 rounded-[34px] border border-emerald-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:col-span-5">
          <span className="brut-tag brut-white w-fit">Saved by waiting</span>
          <p className="brut brut-lime w-fit px-4 py-2 text-4xl font-bold tracking-tight tabular-nums">{rupees(saved)}</p>
        </div>
        <div className="rounded-[34px] border border-line bg-paper p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:col-span-7">
          <p className="text-base leading-relaxed text-ink">
            {open.length === 0
              ? "Nothing waiting. Check something you're tempted to buy, then park it here for 48 days. Most of the urge is gone by then."
              : `${open.length} ${open.length === 1 ? "thing is" : "things are"} cooling off. Drop the ones you don't need and the money counts as kept.`}
          </p>
          <button type="button" onClick={onCheck} className="brut-btn rim-button mt-4 min-h-12 px-6">
            Check something new
          </button>
        </div>
      </div>

      {open.length > 0 && (
        <ul className="space-y-4">
          {open.map((it) => {
            const st = statusOf(it, now);
            const bt = bestTime(it);
            const move = priceMove(it);
            return (
              <li key={it.id} className="plate p-4 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-lg font-semibold text-onbg">{it.name}</p>
                    <p className="text-sm text-onbg-soft">
                      {rupees(it.price)}
                      {it.store ? ` on ${it.store}` : ""}
                      {it.mrp && it.mrp > it.price ? ` (page MRP ${rupees(it.mrp)})` : ""}
                    </p>
                  </div>
                  <span className={`brut-tag ${st === "ready" ? "brut-lime" : "brut-white"} tabular-nums`}>
                    {st === "ready" ? "Decide now" : timeLeft(it, now)}
                  </span>
                </div>

                <div className="brut-well mt-4 p-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="brut-tag brut-white">Best time to buy</span>
                    <span className={`brut-tag ${TONE[bt.tone]}`}>{bt.label}</span>
                  </div>
                  <p className="mt-2 text-base font-semibold text-ink">{bt.headline}</p>
                  <p className="mt-1 text-sm leading-relaxed text-ink">{bt.detail}</p>
                  <div className="mt-3 border-t border-ink/10 pt-3">
                    <span className="brut-tag brut-sky">Price usually lowest</span>
                    <ul className="mt-2 space-y-1.5 text-sm leading-relaxed text-ink">
                      {bt.lowest.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  </div>
                  {move && (
                    <p className="mt-2 text-sm font-semibold text-ink">
                      <span className={`brut-tag mr-2 ${move.diff < 0 ? "brut-lime" : "brut-red"}`}>{move.diff < 0 ? "Cheaper now" : "Costs more now"}</span>
                      {rupees(it.lastPrice ?? it.price)} today, {rupees(Math.abs(move.diff))} {move.diff < 0 ? "lower" : "higher"} ({Math.abs(move.pct)}%) than when you saved it.
                    </p>
                  )}
                </div>

                {editing === it.id && (
                  <form
                    className="mt-4 flex flex-wrap items-center gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void recheck(it);
                    }}
                  >
                    <label htmlFor={`np-${it.id}`} className="text-sm font-semibold text-onbg">
                      Today&apos;s price &#8377;
                    </label>
                    <input
                      id={`np-${it.id}`}
                      inputMode="numeric"
                      autoComplete="off"
                      value={newPrice}
                      onChange={(e) => setNewPrice(e.target.value.replace(/\D/g, "").slice(0, 8))}
                      placeholder={String(it.price)}
                      className="lg-field min-h-11 w-32 px-3 text-base tabular-nums"
                    />
                    <button type="submit" disabled={busy === it.id} className="brut-btn rim-button min-h-11 px-5 disabled:opacity-60">
                      {busy === it.id ? "Checking…" : "Re-check"}
                    </button>
                    <button type="button" className="lg-chip min-h-11 rounded-full px-4 text-sm font-semibold" onClick={() => setEditing(null)}>
                      Cancel
                    </button>
                  </form>
                )}
                {problem?.id === it.id && (
                  <p role="alert" className="mt-3 text-sm font-semibold text-scam">
                    {problem.text}
                  </p>
                )}

                <div className="mt-4 flex flex-wrap gap-2">
                  {st === "ready" ? (
                    <>
                      <button type="button" className="brut-btn rim-button min-h-11 px-5" onClick={() => markWish(it.id, "dropped")}>
                        Don&apos;t need it, keep the money
                      </button>
                      <button type="button" className="lg-chip min-h-11 rounded-full px-5 text-sm font-semibold" onClick={() => markWish(it.id, "bought")}>
                        I bought it
                      </button>
                    </>
                  ) : (
                    <button type="button" className="lg-chip min-h-11 rounded-full px-5 text-sm font-semibold" onClick={() => markWish(it.id, "dropped")}>
                      Drop it now
                    </button>
                  )}
                  <button
                    type="button"
                    className="lg-chip min-h-11 rounded-full px-5 text-sm font-semibold"
                    onClick={() => {
                      setProblem(null);
                      setNewPrice("");
                      setEditing(editing === it.id ? null : it.id);
                    }}
                  >
                    Update price
                  </button>
                  <button type="button" className="lg-chip min-h-11 rounded-full px-5 text-sm font-semibold" onClick={() => downloadIcs(it)}>
                    Remind me
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {closed.length > 0 && (
        <section aria-labelledby="done-heading" className="rounded-[34px] border border-line bg-paper p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <h2 id="done-heading" className="text-lg font-medium tracking-tight text-ink">
            Decided
          </h2>
          <ul className="mt-3 space-y-2">
            {closed.map((it) => (
              <li key={it.id} className="flex flex-wrap items-center justify-between gap-2 text-sm text-ink">
                <span>
                  {it.name} &middot; {rupees(it.price)} &middot;{" "}
                  <strong>{it.done === "dropped" ? "dropped, money kept" : "bought"}</strong>
                </span>
                <button type="button" className="min-h-9 px-1 text-xs font-semibold underline underline-offset-2" onClick={() => removeWish(it.id)}>
                  Remove<span className="sr-only"> {it.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
