"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { beforeYouBuy, readProduct, ApiError, type BuyResponse, type ProductRead } from "@/lib/api";
import { PRIYA } from "@/lib/demo";
import { diaryStore, planStore, summarise } from "@/lib/diary";
import { fileToBase64Jpeg } from "@/lib/image";
import { addWish, openCount, wishStore } from "@/lib/wishlist";
import ModeTabs from "@/components/ModeTabs";
import PickCards from "@/components/PickCards";
import UploadBox from "@/components/UploadBox";
import Wishlist from "@/components/Wishlist";
import { BudgetLinks, DiscountCheck, PriceVerdict, SameItemNote, StoreLinks, TrendCard } from "@/components/BuyInsights";

const digitsOnly = (v: string) => v.replace(/\D/g, "").slice(0, 9);
const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

type View = "check" | "wishlist";

export default function BuyClient() {
  const params = useSearchParams();
  const router = useRouter();
  const isDemo = params.get("demo") === "priya";
  const fast = params.get("fast") === "1"; // demo speed: a one-minute wait instead of 48 days
  const view: View = params.get("view") === "wishlist" ? "wishlist" : "check";

  const [product, setProduct] = useState("");
  const [price, setPrice] = useState("");
  const [budget, setBudget] = useState("");
  const [mrp, setMrp] = useState<number | null>(null); // the struck-through price read from a screenshot
  const [loading, setLoading] = useState(false);
  const [reading, setReading] = useState(false);
  const [readInfo, setReadInfo] = useState<ProductRead | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BuyResponse | null>(null);
  const [checkedProduct, setCheckedProduct] = useState("");
  const [checkedPrice, setCheckedPrice] = useState(0);
  const [checkedMrp, setCheckedMrp] = useState<number | null>(null);
  const [checkedBudget, setCheckedBudget] = useState<number | null>(null);
  const [wished, setWished] = useState(false);
  const [skipWish, setSkipWish] = useState(false);
  const [slowRead, setSlowRead] = useState(false);
  const [uploadKey, setUploadKey] = useState(0); // bumping it empties the screenshot box
  const autoRan = useRef(false);

  // The AI that reads screenshots is sometimes slow on the free tier: say so instead of looking stuck.
  useEffect(() => {
    if (!reading) return;
    const t = window.setTimeout(() => setSlowRead(true), 6000);
    return () => {
      window.clearTimeout(t);
      setSlowRead(false);
    };
  }, [reading]);

  const wishCount = openCount(wishStore.useValue());
  const entries = diaryStore.useValue();
  const plan = planStore.useValue();
  const money = useMemo(() => (result ? summarise(entries, plan) : null), [entries, plan, result]);

  function setView(next: View) {
    const q = new URLSearchParams(params.toString());
    if (next === "wishlist") q.set("view", "wishlist");
    else q.delete("view");
    router.replace(q.size ? `/buy?${q}` : "/buy", { scroll: false });
  }

  async function run(p: string, pr: string, b: string, opts: { demo?: boolean; mrp?: number | null } = {}) {
    const name = p.trim();
    const priceNum = Number(pr);
    const budgetNum = b ? Number(b) : undefined;
    const mrpNum = opts.mrp && opts.mrp > priceNum * 1.05 ? opts.mrp : null;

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
    setWished(false);
    setSkipWish(false);
    setLoading(true);
    try {
      const res = await beforeYouBuy({
        product: name,
        price: priceNum,
        ...(budgetNum && budgetNum > 0 ? { budget: budgetNum } : {}),
        ...(mrpNum ? { mrp: mrpNum } : {}),
        ...(opts.demo ? { demo: true } : {}),
      });
      setCheckedProduct(name);
      setCheckedPrice(priceNum);
      setCheckedMrp(mrpNum);
      setCheckedBudget(budgetNum && budgetNum > 0 ? budgetNum : null);
      setResult(res);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  /* The cross: empty the form, the screenshot and the result so the next check starts clean. */
  function clearAll() {
    setProduct("");
    setPrice("");
    setBudget("");
    setMrp(null);
    setReadInfo(null);
    setResult(null);
    setError(null);
    setWished(false);
    setSkipWish(false);
    setUploadKey((k) => k + 1);
    if (isDemo) {
      const q = new URLSearchParams(params.toString());
      q.delete("demo");
      router.replace(q.size ? `/buy?${q}` : "/buy", { scroll: false });
    }
  }

  /* A screenshot of a product page: read the name, price and MRP, fill the form, then run the normal check. */
  async function fromScreenshot(b64: string | null) {
    setReadInfo(null);
    setMrp(null);
    if (!b64) return;
    setError(null);
    setReading(true);
    try {
      const info = await readProduct(b64);
      setReadInfo(info);
      setProduct(info.name);
      setMrp(info.mrp);
      if (info.price) {
        setPrice(String(info.price));
        void run(info.name, String(info.price), budget, { mrp: info.mrp });
      } else {
        setError("We read the product but not its price. Type the price and press the button.");
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "We couldn't read that screenshot. Type the product and price instead.");
    } finally {
      setReading(false);
    }
  }

  /* A sample product page (made by us) so anyone can try the screenshot flow without a shopping app open. */
  async function trySample() {
    setError(null);
    try {
      const blob = await (await fetch("/samples/product-earbuds.png")).blob();
      await fromScreenshot(await fileToBase64Jpeg(new File([blob], "sample-product-page.png", { type: "image/png" })));
    } catch {
      setError("We couldn't load the sample. Type a product and price instead.");
    }
  }

  useEffect(() => {
    if (!isDemo || autoRan.current) return;
    autoRan.current = true; // guards against StrictMode's double effect
    const { product: p, price: pr, budget: b } = PRIYA.buy;
    setProduct(p);
    setPrice(String(pr));
    setBudget(String(b));
    void run(p, String(pr), String(b), { demo: true });
  }, [isDemo]);

  /* What the price means in the student's own money: their daily plan if they set one, else last week's spending. */
  const dayShare = (() => {
    if (!money || checkedPrice <= 0) return null;
    if (money.plan && !money.plan.ended && money.plan.perDay > 0) return { perDay: money.plan.perDay, label: "your safe daily spend" };
    if (money.week > 0) return { perDay: money.week / 7, label: "your usual daily spending" };
    return null;
  })();

  const lede =
    view === "wishlist"
      ? "Things you almost bought wait here for 48 days, each with when its price is usually lowest. Most of the urge is gone by then."
      : "Tell us what you’re about to buy, or drop a screenshot of the page. We check if the price and the “70% off” are real, whether to wait, cheaper picks, other trusted stores, and what it really costs in canteen lunches.";

  return (
    <div className="fit-stack">
      <header className="rise max-w-2xl">
        <h1 className="display display-fit text-onbg">
          Think first.
          <br />
          Then buy.
        </h1>
        <p className="fit-lede max-w-xl leading-relaxed text-onbg-soft">{lede}</p>
        <div className="mt-4">
          <ModeTabs
            label="Before you buy"
            idPrefix="buy"
            value={view}
            onChange={setView}
            options={[
              { value: "check", label: "Check a purchase" },
              { value: "wishlist", label: "Wishlist", badge: wishCount },
            ]}
          />
        </div>
      </header>

      <div id="buy-panel" role="tabpanel" aria-labelledby={`buy-tab-${view}`} className="fit-stack">
        {view === "wishlist" ? (
          <Wishlist onCheck={() => setView("check")} />
        ) : (
          <>
            <form
              className="plate wipe space-y-5 p-5 sm:p-7"
              style={{ ["--d" as string]: "80ms" }}
              onSubmit={(e) => {
                e.preventDefault();
                void run(product, price, budget, { mrp });
              }}
            >
              <div>
                <p className="mb-2 text-sm font-semibold text-onbg">Drop a screenshot of the product page</p>
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <UploadBox key={uploadKey} onChange={(b64) => void fromScreenshot(b64)} disabled={loading || reading} />
                  <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
                    <span className="brut-tag brut-pop brut-yellow -rotate-2" aria-hidden="true">
                      Demo
                    </span>
                    <button
                      type="button"
                      disabled={loading || reading}
                      onClick={() => void trySample()}
                      className="lg-chip inline-flex min-h-11 items-center rounded-full px-3.5 text-xs font-semibold disabled:opacity-60"
                    >
                      Try a sample screenshot
                    </button>
                  </div>
                </div>
                {reading && (
                  <p role="status" className="mt-2 text-sm text-onbg-soft">
                    Reading the product and price&hellip;
                    {slowRead && " The AI is a little slow right now, hang on (or type it below)."}
                  </p>
                )}
                {readInfo && !reading && (
                  <p className="mt-2 text-sm text-onbg-soft">
                    <span className="brut-tag brut-lime mr-2">Read from your screenshot</span>
                    <strong className="text-onbg">{readInfo.name}</strong>
                    {readInfo.price ? ` · ${rupees(readInfo.price)}` : ""}
                    {readInfo.mrp ? ` · page MRP ${rupees(readInfo.mrp)}` : ""}
                    {readInfo.store !== "other" ? ` · ${readInfo.store}` : ""}
                  </p>
                )}
                <p className="mt-3 text-sm text-onbg-soft">or type it</p>
              </div>

              <div>
                <label htmlFor="product" className="mb-1.5 block text-sm font-semibold text-onbg">
                  What do you want to buy?
                </label>
                <input
                  id="product"
                  type="text"
                  value={product}
                  onChange={(e) => {
                    setProduct(e.target.value);
                    setMrp(null); // a different product: the old page's MRP no longer applies
                  }}
                  disabled={loading}
                  maxLength={120}
                  placeholder="e.g. boAt earbuds"
                  className="lg-field min-h-12 w-full px-4 text-base disabled:opacity-60"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="price" className="mb-1.5 block text-sm font-semibold text-onbg">
                    Price (&#8377;)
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
                  <label htmlFor="budget" className="mb-1.5 block text-sm font-semibold text-onbg">
                    Your budget (&#8377;), optional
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

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="submit"
                  disabled={loading}
                  className="brut-btn rim-button min-h-12 w-full px-7 disabled:opacity-60 sm:w-auto"
                  data-spec
                  suppressHydrationWarning
                >
                  {loading ? "Finding cheaper options…" : "Find cheaper options"}
                </button>
                {(product || price || budget || result || readInfo || error) && (
                  <button
                    type="button"
                    onClick={clearAll}
                    disabled={loading || reading}
                    className="lg-chip inline-flex min-h-12 items-center gap-1.5 rounded-full px-4 text-sm font-semibold disabled:opacity-60"
                  >
                    <svg viewBox="0 0 20 20" fill="none" className="size-3.5" aria-hidden="true">
                      <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                    </svg>
                    Clear
                  </button>
                )}
              </div>
            </form>

            {error && (
              <p role="alert" className="brut brut-white flex items-start gap-3 p-4 text-base font-medium">
                <span className="brut-tag brut-red shrink-0">Oops</span>
                <span>{error}</span>
              </p>
            )}

            <div aria-live="polite" className="stagger space-y-6">
              {loading && (
                <p className="rounded-[34px] border border-line bg-paper p-5 text-base text-mute shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                  Working out what this is and what fits your budget&hellip; (the first check after a quiet spell can take ~30 s)
                </p>
              )}

              {result && !loading && (
                <>
                  <SameItemNote understood={result.understood} sameItem={result.same_item} />
                  <DiscountCheck check={result.discount_check} />
                  <PriceVerdict check={result.price_check} advice={result.advice} />

                  {!skipWish && (
                    <div className="plate flex flex-wrap items-center justify-between gap-3 p-5">
                      <p className="text-base text-onbg">
                        {wished
                          ? fast
                            ? "Saved. It will be ready to decide in one minute (demo speed)."
                            : "Saved. We'll ask you again in 48 days."
                          : "Not sure? Park it for 48 days. Most of the urge is gone by then, and we'll tell you when the price is usually lowest."}
                      </p>
                      {wished ? (
                        <button type="button" className="brut-btn rim-button min-h-12 px-6" onClick={() => setView("wishlist")}>
                          Open wishlist
                        </button>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            className="brut-btn rim-button min-h-12 px-6"
                            onClick={() => {
                              addWish({ name: checkedProduct, price: checkedPrice, mrp: checkedMrp, store: readInfo?.store, result, fast });
                              setWished(true);
                            }}
                          >
                            Add to wishlist
                          </button>
                          <button type="button" className="lg-chip min-h-12 rounded-full px-5 text-sm font-semibold" onClick={() => setSkipWish(true)}>
                            Buy anyway
                          </button>
                        </div>
                      )}
                    </div>
                  )}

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
                          {dayShare && (
                            <p className="mt-2 text-sm leading-relaxed text-ink">
                              That is about{" "}
                              <strong>
                                {(() => {
                                  const d = checkedPrice / dayShare.perDay;
                                  return d < 10 ? d.toFixed(1) : Math.round(d);
                                })()}{" "}
                                days
                              </strong>{" "}
                              of {dayShare.label} ({rupees(Math.round(dayShare.perDay))} a day, from your Diary).
                            </p>
                          )}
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
                              &#10003;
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
          </>
        )}
      </div>
    </div>
  );
}
