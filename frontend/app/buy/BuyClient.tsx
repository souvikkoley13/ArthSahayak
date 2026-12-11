"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { beforeYouBuy, ApiError, type BuyResponse } from "@/lib/api";
import { PRIYA } from "@/lib/demo";
import PickCards from "@/components/PickCards";

const digitsOnly = (v: string) => v.replace(/\D/g, "").slice(0, 9);
const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

export default function BuyClient() {
  const params = useSearchParams();
  const isDemo = params.get("demo") === "priya";

  const [product, setProduct] = useState("");
  const [price, setPrice] = useState("");
  const [budget, setBudget] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BuyResponse | null>(null);
  const [checkedPrice, setCheckedPrice] = useState(0);
  const autoRan = useRef(false);

  async function run(p: string, pr: string, b: string) {
    const name = p.trim();
    const priceNum = Number(pr);
    const budgetNum = b ? Number(b) : undefined;

    if (!name) {
      setError("Tell us what you want to buy.");
      return;
    }
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      setError("Enter the price in rupees.");
      return;
    }

    setError(null);
    setResult(null);
    setLoading(true);
    try {
      const res = await beforeYouBuy({
        product: name,
        price: priceNum,
        ...(budgetNum && budgetNum > 0 ? { budget: budgetNum } : {}),
      });
      setCheckedPrice(priceNum);
      setResult(res);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!isDemo || autoRan.current) return;
    autoRan.current = true; // guards against StrictMode's double effect
    const { product: p, price: pr, budget: b } = PRIYA.buy;
    setProduct(p);
    setPrice(String(pr));
    setBudget(String(b));
    void run(p, String(pr), String(b));
  }, [isDemo]);

  return (
    <div className="fit-stack">
      <header className="rise max-w-2xl">
        <h1 className="display display-fit text-onbg">
          Think first.
          <br />
          Then buy.
        </h1>
        <p className="fit-lede max-w-xl leading-relaxed text-onbg-soft">
          Tell us what you&apos;re about to buy. We find cheaper picks, student perks, and what it really costs in canteen lunches.
        </p>
      </header>

      <form
        className="plate wipe space-y-5 p-5 sm:p-7" style={{ ["--d" as string]: "80ms" }}
        onSubmit={(e) => {
          e.preventDefault();
          void run(product, price, budget);
        }}
      >
        <div>
          <label htmlFor="product" className="mb-1.5 block text-sm font-medium text-onbg">
            What do you want to buy?
          </label>
          <input
            id="product"
            type="text"
            value={product}
            onChange={(e) => setProduct(e.target.value)}
            disabled={loading}
            maxLength={120}
            placeholder="e.g. boAt earbuds"
            className="min-h-12 w-full rounded-[24px] border border-white/15 bg-white/[0.07] px-4 text-base text-onbg placeholder:text-white/55 focus:border-white/40 disabled:opacity-60"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="price" className="mb-1.5 block text-sm font-medium text-onbg">
              Price (₹)
            </label>
            <input
              id="price"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={price}
              onChange={(e) => setPrice(digitsOnly(e.target.value))}
              disabled={loading}
              placeholder="4000"
              className="min-h-12 w-full rounded-[24px] border border-white/15 bg-white/[0.07] px-4 text-base tabular-nums text-onbg placeholder:text-white/55 focus:border-white/40 disabled:opacity-60"
            />
          </div>
          <div>
            <label htmlFor="budget" className="mb-1.5 block text-sm font-medium text-onbg">
              Your budget (₹), optional
            </label>
            <input
              id="budget"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={budget}
              onChange={(e) => setBudget(digitsOnly(e.target.value))}
              disabled={loading}
              placeholder="1800"
              className="min-h-12 w-full rounded-[24px] border border-white/15 bg-white/[0.07] px-4 text-base tabular-nums text-onbg placeholder:text-white/55 focus:border-white/40 disabled:opacity-60"
            />
          </div>
        </div>

        <div className="pt-1">
          <button
            type="submit"
            disabled={loading}
            className="inline-flex min-h-12 w-full items-center justify-center rim-button rounded-full bg-paper px-7 text-sm font-semibold text-ink shadow-[0_10px_30px_rgba(10,14,8,0.35)] transition hover:bg-white disabled:opacity-60 sm:w-auto"
            data-spec
            suppressHydrationWarning
          >
            {loading ? "Finding cheaper options…" : "Find cheaper options"}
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
        {loading && (
          <p className="rounded-[34px] border border-line bg-paper p-5 text-base text-mute shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            Comparing prices and student perks…
          </p>
        )}

        {result && !loading && (
          <>
            {(result.nudge || result.saving > 0) && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                {result.nudge && (
                  <div
                    className={`mesh-caution rounded-[34px] border border-amber-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] ${
                      result.saving > 0 ? "sm:col-span-8" : "sm:col-span-12"
                    }`}
                  >
                    <span className="inline-flex items-center rounded-full border border-amber-200 bg-white/80 px-2.5 py-0.5 text-xs font-semibold text-caution">
                      Insight
                    </span>
                    <p className="mt-2.5 text-base font-medium leading-relaxed text-ink">
                      {result.nudge}
                    </p>
                  </div>
                )}

                {result.saving > 0 && (
                  <div
                    className={`mesh-safe flex flex-col justify-between rounded-[34px] border border-emerald-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] ${
                      result.nudge ? "sm:col-span-4" : "sm:col-span-12"
                    }`}
                  >
                    <span className="inline-flex w-fit items-center rounded-full border border-emerald-200 bg-white/80 px-2.5 py-0.5 text-xs font-semibold text-safe">
                      Potential savings
                    </span>
                    <p className="mt-3 text-3xl font-medium tracking-tight tabular-nums text-safe">
                      {rupees(result.saving)}
                    </p>
                  </div>
                )}
              </div>
            )}

            <section aria-labelledby="picks-heading">
              <h2 id="picks-heading" className="mb-3 text-xl font-normal tracking-tight text-onbg">
                Cheaper picks
              </h2>
              <PickCards picks={result.picks} originalPrice={checkedPrice} />
            </section>

            {result.perks.length > 0 && (
              <section
                aria-labelledby="perks-heading"
                className="rounded-[34px] border border-line bg-paper p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
              >
                <h2 id="perks-heading" className="text-lg font-medium tracking-tight text-ink">
                  Student perks
                </h2>
                <ul className="mt-3 space-y-2 text-base text-ink">
                  {result.perks.map((perk) => (
                    <li key={perk} className="flex items-start gap-2.5">
                      <span
                        aria-hidden="true"
                        className="mt-1 flex size-5 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-xs font-medium text-safe"
                      >
                        ✓
                      </span>
                      <span className="leading-relaxed">{perk}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
