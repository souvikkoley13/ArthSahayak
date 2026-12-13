"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { beforeYouBuy, ApiError, type BuyResponse } from "@/lib/api";
import { PRIYA } from "@/lib/demo";
import PickCards from "@/components/PickCards";
import { BudgetLinks, PriceVerdict, SameItemNote, StoreLinks, TrendCard } from "@/components/BuyInsights";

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
  const [checkedBudget, setCheckedBudget] = useState<number | null>(null);
  const autoRan = useRef(false);

  async function run(p: string, pr: string, b: string, demo = false) {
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
        ...(demo ? { demo: true } : {}),
      });
      setCheckedPrice(priceNum);
      setCheckedBudget(budgetNum && budgetNum > 0 ? budgetNum : null);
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
    void run(p, String(pr), String(b), true);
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
          Tell us what you&apos;re about to buy. We check if the price is fair, whether to wait, cheaper picks, other trusted stores, and what it really costs in canteen lunches.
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
            className="lg-field min-h-12 w-full px-4 text-base disabled:opacity-60"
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
              className="lg-field min-h-12 w-full px-4 text-base tabular-nums disabled:opacity-60"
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
              className="lg-field min-h-12 w-full px-4 text-base tabular-nums disabled:opacity-60"
            />
          </div>
        </div>

        <div className="pt-1">
          <button
            type="submit"
            disabled={loading}
            className="brut-btn rim-button min-h-12 w-full px-7 disabled:opacity-60 sm:w-auto"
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
          className="brut brut-white flex items-start gap-3 p-4 text-base font-medium"
        >
          <span className="brut-tag brut-red shrink-0">Oops</span>
          <span>{error}</span>
        </p>
      )}

      <div aria-live="polite" className="stagger space-y-6">
        {loading && (
          <p className="rounded-[34px] border border-line bg-paper p-5 text-base text-mute shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            Working out what this is and what fits your budget… (the first check after a quiet spell can take ~30 s)
          </p>
        )}

        {result && !loading && (
          <>
            <SameItemNote understood={result.understood} sameItem={result.same_item} />
            <PriceVerdict check={result.price_check} advice={result.advice} />

            <section aria-labelledby="picks-heading">
              <h2 id="picks-heading" className="mb-3 text-xl font-normal tracking-tight text-onbg">
                {checkedBudget && checkedBudget < checkedPrice
                  ? `Best picks within your ${rupees(checkedBudget)} budget`
                  : "Cheaper alternatives"}
              </h2>
              <PickCards picks={result.picks} originalPrice={result.anchor_price ?? checkedPrice} />
              {result.ai_note && <p className="mt-3 text-sm text-onbg-soft">{result.ai_note}</p>}
            </section>
            <TrendCard trend={result.trend} />

            {(result.nudge || result.saving > 0) && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                {result.nudge && (
                  <div
                    className={`mesh-caution rounded-[34px] border border-amber-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] ${
                      result.saving > 0 ? "sm:col-span-8" : "sm:col-span-12"
                    }`}
                  >
                    <span className="brut-tag brut-white">Insight</span>
                    <p className="brut-headline mt-3 text-xl sm:text-2xl">{result.nudge}</p>
                  </div>
                )}

                {result.saving > 0 && (
                  <div
                    className={`mesh-safe flex flex-col justify-between rounded-[34px] border border-emerald-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] ${
                      result.nudge ? "sm:col-span-4" : "sm:col-span-12"
                    }`}
                  >
                    <span className="brut-tag brut-white w-fit">
                      {result.anchor_price != null && result.anchor_price < checkedPrice ? "Savings vs a normal price" : "Potential savings"}
                    </span>
                    <p className="brut brut-lime mt-3 w-fit px-4 py-2 text-4xl font-bold tracking-tight tabular-nums">
                      {rupees(result.saving)}
                    </p>
                  </div>
                )}
              </div>
            )}


            <BudgetLinks links={result.budget_links} />

            <StoreLinks stores={result.stores} />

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
                        className="brut-tag brut-lime mt-0.5 !size-6 shrink-0 justify-center !px-0 !py-0 text-xs"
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
