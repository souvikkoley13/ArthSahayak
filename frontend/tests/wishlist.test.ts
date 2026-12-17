import { beforeEach, describe, expect, it } from "vitest";
import type { BuyResponse } from "@/lib/api";
import { qrCatchStore, qrCatchTotal, recordQrCatch } from "@/lib/impact";
import {
  COOL_OFF_DAYS, COOL_OFF_MS, FAST_MS, addWish, bestTime, fmtDate, lowestLines, markWish, openCount, priceMove, reminderIcs,
  removeWish, savedByWaiting, snapshotOf, statusOf, timeLeft, updatePrice, wishStore, type WishItem,
} from "@/lib/wishlist";
import { installBrowser, type MemoryStorage } from "./helpers";

let storage: MemoryStorage;
beforeEach(() => {
  storage = installBrowser();
});

const TODAY = "2026-12-16";

/** The slice of a Before-you-buy answer the wishlist remembers. */
function buyResult(over: Partial<BuyResponse> = {}): BuyResponse {
  return {
    picks: [], perks: [], nudge: "", saving: 0,
    price_check: { verdict: "fair", headline: "Fair price", detail: "", product: "boAt earbuds", typical: 1800, low: 700, high: 4500, ratio: 1 },
    advice: { action: "wait", headline: "A big sale is close", detail: "If it isn't urgent, wait." },
    next_sale: { name: "Year-end sales", in_days: 4, on_now: false },
    trend: { direction: "stable", change_30d: 0, change_90d: 0, points: [], lowest: { label: "Oct", price: 1500 }, basis: "Indicative" },
    ...over,
  } as BuyResponse;
}

const item = (over: Partial<WishItem> = {}): WishItem => ({
  id: "w1", name: "boAt Airdopes 141", price: 1299, store: "", addedAt: 0, readyAt: COOL_OFF_MS, ...over,
});

describe("snapshotOf", () => {
  it("keeps the usual price, the advice and the sale date (today + days away)", () => {
    expect(snapshotOf(buyResult(), TODAY)).toEqual({
      usual: 1800,
      lowest: { label: "Oct", price: 1500 },
      advice: { action: "wait", headline: "A big sale is close", detail: "If it isn't urgent, wait." },
      sale: { name: "Year-end sales", startsOn: "2026-12-20", onNow: false },
    });
  });

  it("falls back to the sale inside the trend, and to nothing for an unknown product", () => {
    const viaTrend = buyResult({ next_sale: undefined, trend: { next_sale: { name: "Diwali sales", in_days: 10, on_now: false } } as BuyResponse["trend"] });
    expect(snapshotOf(viaTrend, TODAY).sale).toEqual({ name: "Diwali sales", startsOn: "2026-12-26", onNow: false });
    expect(snapshotOf(null, TODAY)).toEqual({ usual: null, lowest: null, advice: null, sale: null });
    expect(snapshotOf(buyResult({ price_check: null, advice: null, next_sale: null, trend: null }), TODAY)).toEqual({ usual: null, lowest: null, advice: null, sale: null });
  });
});

describe("the 48 day wait", () => {
  it("is 48 days long, and the demo wait is one minute", () => {
    expect(COOL_OFF_DAYS).toBe(48);
    expect(COOL_OFF_MS).toBe(48 * 24 * 3_600_000);
    expect(FAST_MS).toBe(60_000);
  });

  it("is waiting until readyAt, then ready, then decided", () => {
    const it1 = item({ readyAt: 1000 });
    expect(statusOf(it1, 999)).toBe("waiting");
    expect(statusOf(it1, 1000)).toBe("ready");
    expect(statusOf({ ...it1, done: "dropped" }, 5)).toBe("dropped");
  });

  it("addWish stores a 48 day item, or a 1 minute one for the demo, with the snapshot", () => {
    const a = addWish({ name: " boAt Airdopes 141 ", price: 1299.4, mrp: 4490, store: "amazon", result: buyResult() });
    expect(a).toMatchObject({ name: "boAt Airdopes 141", price: 1299, mrp: 4490, store: "amazon", usual: 1800 });
    expect(a.readyAt - a.addedAt).toBe(COOL_OFF_MS);
    expect(a.advice?.action).toBe("wait");
    const b = addWish({ name: "Shoes", price: 899, store: "other", fast: true });
    expect(b.readyAt - b.addedAt).toBe(FAST_MS);
    expect(b.store).toBe(""); // "other" is not a store worth showing
    expect(wishStore.read().map((x) => x.name)).toEqual(["Shoes", "boAt Airdopes 141"]);
  });

  it("timeLeft counts down in days, then hours, then minutes, never below one minute while waiting", () => {
    expect(timeLeft(item({ readyAt: COOL_OFF_MS }), 0)).toBe("48 days left");
    expect(timeLeft(item({ readyAt: COOL_OFF_MS }), 3_600_000)).toBe("47 days 23 h left");
    expect(timeLeft(item({ readyAt: 24 * 3_600_000 }), 0)).toBe("1 day left");
    const it1 = item({ readyAt: 10 * 3_600_000 + 5 * 60_000 });
    expect(timeLeft(it1, 0)).toBe("10 h 5 min left");
    expect(timeLeft(it1, 10 * 3_600_000)).toBe("5 min left");
    expect(timeLeft(it1, it1.readyAt - 1000)).toBe("1 min left");
  });
});

describe("Saved by waiting", () => {
  it("adds up only the items the student dropped", () => {
    const items = [item({ id: "a", price: 4000, done: "dropped" }), item({ id: "b", price: 1299, done: "bought" }), item({ id: "c", price: 999 })];
    expect(savedByWaiting(items)).toBe(4000);
    expect(openCount(items)).toBe(1);
  });

  it("markWish and removeWish update the stored list", () => {
    const a = addWish({ name: "A", price: 100 });
    addWish({ name: "B", price: 200 });
    expect(markWish(a.id, "dropped").find((x) => x.id === a.id)?.done).toBe("dropped");
    expect(savedByWaiting(wishStore.read())).toBe(100);
    expect(removeWish(a.id).map((x) => x.name)).toEqual(["B"]);
  });
});

describe("best time to buy", () => {
  it("'wait' with a sale names the sale, the date and the days away", () => {
    const bt = bestTime(item({ advice: buyResult().advice as WishItem["advice"], sale: { name: "Year-end sales", startsOn: "2026-12-20", onNow: false }, readyAt: Date.UTC(2027, 1, 1) }), TODAY);
    expect(bt).toMatchObject({ tone: "yellow", label: "Wait", headline: "Wait for Year-end sales" });
    expect(bt.lowest[0]).toBe("Prices are usually lowest during Year-end sales, around 20 Dec (about 4 days away).");
  });

  it("a sale that is on now says to compare today; a date already past is treated the same", () => {
    const advice = { action: "wait", headline: "h", detail: "d" } as const;
    expect(bestTime(item({ advice, sale: { name: "Diwali sales", startsOn: "2026-12-16", onNow: true } }), TODAY).headline).toBe("Diwali sales are on around now");
    expect(bestTime(item({ advice, sale: { name: "Diwali sales", startsOn: "2026-12-10", onNow: false } }), TODAY).headline).toBe("Diwali sales are on around now");
  });

  it("maps the other calls to a clear tone", () => {
    const base = { headline: "H", detail: "D" };
    expect(bestTime(item({ advice: { action: "skip", ...base } }), TODAY)).toMatchObject({ tone: "red", label: "Skip", headline: "H" });
    expect(bestTime(item({ advice: { action: "careful", ...base } }), TODAY).tone).toBe("red");
    expect(bestTime(item({ advice: { action: "buy_now", ...base } }), TODAY)).toMatchObject({ tone: "lime", label: "Buy soon" });
    expect(bestTime(item({ advice: { action: "ok", ...base } }), TODAY)).toMatchObject({ tone: "lime", label: "Fine" });
    expect(bestTime(item({ advice: { action: "wait", ...base } }), TODAY)).toMatchObject({ tone: "yellow", label: "Wait" });
  });

  it("with no advice it says it cannot time the purchase instead of guessing", () => {
    expect(bestTime(item(), TODAY)).toMatchObject({ tone: "white", label: "Compare" });
    expect(bestTime(item({ advice: { action: "unknown", headline: "", detail: "" } }), TODAY).label).toBe("Compare");
  });

  it("says when the price is usually lowest: the next sale, the cheapest month, or an honest 'no history'", () => {
    const sale = { name: "Big Billion Days / Great Indian Festival", startsOn: "2027-02-10", onNow: false };
    // a sale beyond the 48 days says so
    const far = lowestLines(item({ sale, addedAt: 0, readyAt: Date.UTC(2026, 11, 20) }), TODAY);
    expect(far[0]).toContain("around 10 Feb (about 56 days away). That is after your 48 days are up.");
    // within the wait: no warning
    const near = lowestLines(item({ sale: { name: "Year-end sales", startsOn: "2026-12-20", onNow: false }, readyAt: Date.UTC(2027, 1, 1) }), TODAY);
    expect(near[0]).toBe("Prices are usually lowest during Year-end sales, around 20 Dec (about 4 days away).");
    // a sale that is on now
    expect(lowestLines(item({ sale: { name: "Diwali sales", startsOn: "2026-12-16", onNow: true } }), TODAY)[0]).toBe("Diwali sales are on around now, which is when prices are usually lowest.");
    // history: cheapest month, or already at the lowest
    expect(lowestLines(item({ usual: 1800, lowest: { label: "Oct", price: 1500 } }), TODAY)).toEqual(["Over the last 6 months the usual price was lowest in Oct, about \u20B91,500 (\u20B91,800 now)."]);
    expect(lowestLines(item({ usual: 1500, lowest: { label: "Oct", price: 1500 } }), TODAY)).toEqual(["The usual price is at its lowest of the last 6 months right now."]);
    // nothing known: it says so and names the big sales instead of inventing a date
    const none = lowestLines(item(), TODAY);
    expect(none).toHaveLength(1);
    expect(none[0]).toContain("We don't have a price history");
    expect(none[0]).toContain("Big Billion Days");
  });

  it("every best-time call carries the lowest-price lines", () => {
    expect(bestTime(item(), TODAY).lowest.length).toBeGreaterThan(0);
    expect(bestTime(item({ advice: { action: "skip", headline: "h", detail: "d" } }), TODAY).lowest.length).toBeGreaterThan(0);
  });

  it("fmtDate is day and short month", () => {
    expect(fmtDate("2026-09-23")).toBe("23 Sep");
    expect(fmtDate("2027-01-01")).toBe("1 Jan");
  });
});

describe("Update price", () => {
  it("remembers the new price and refreshes the advice from a new check", () => {
    const a = addWish({ name: "A", price: 1299, result: buyResult() });
    const fresh = buyResult({ advice: { action: "buy_now", headline: "Prices are rising", detail: "Buy soon" }, price_check: { verdict: "good", headline: "", detail: "", product: "", typical: 1700, low: 700, high: 4500, ratio: 0.7 } });
    const after = updatePrice(a.id, 1099, fresh).find((x) => x.id === a.id) as WishItem;
    expect(after).toMatchObject({ price: 1299, lastPrice: 1099, usual: 1700 });
    expect(after.advice?.action).toBe("buy_now");
    expect(priceMove(after)).toEqual({ diff: -200, pct: -15 });
  });

  it("without a new check it only records the price; an unchanged price is no move", () => {
    const a = addWish({ name: "A", price: 1299, result: buyResult() });
    const after = updatePrice(a.id, 1299).find((x) => x.id === a.id) as WishItem;
    expect(after.advice?.action).toBe("wait"); // kept
    expect(priceMove(after)).toBeNull();
    expect(priceMove(item())).toBeNull();
  });
});

describe("calendar reminder", () => {
  it("has the cool-off reminder, plus the sale reminder only when the advice is 'wait' for a future sale", () => {
    const waiting = item({ advice: { action: "wait", headline: "", detail: "" }, sale: { name: "Year-end sales", startsOn: "2026-12-20", onNow: false } });
    const ics = reminderIcs(waiting, TODAY);
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain("DTSTART;VALUE=DATE:20261220");
    expect(ics).toContain("SUMMARY:Still want boAt Airdopes 141 for ₹1299?");
    expect(ics).toContain("Your 48-day wait on ArthSahayak is over");
    expect(reminderIcs(item(), TODAY).match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(reminderIcs({ ...waiting, sale: { name: "x", startsOn: "2026-12-10", onNow: false } }, TODAY).match(/BEGIN:VEVENT/g)).toHaveLength(1);
  });

  it("escapes commas, semicolons and new lines so a product name cannot break the file", () => {
    const ics = reminderIcs(item({ name: "Shirt, blue; large\nXL" }), TODAY);
    expect(ics).toContain("SUMMARY:Still want Shirt\\, blue\\; large\\nXL for ₹1299?");
    expect(ics.split("\r\n").every((l) => !l.includes("\n"))).toBe(true);
  });
});

describe("stored wishlist is validated", () => {
  it("drops broken items and unknown advice actions", () => {
    storage.setItem("arth.wishlist.v1", JSON.stringify([
      { id: "ok", name: "Good", price: 10, addedAt: 1, readyAt: 2, advice: { action: "wait", headline: "h", detail: "d" } },
      { id: "bad-advice", name: "B", price: 10, addedAt: 1, readyAt: 2, advice: { action: "explode", headline: "h", detail: "d" } },
      { id: "no-price", name: "C", price: 0, addedAt: 1, readyAt: 2 },
      { name: "no id", price: 5, addedAt: 1, readyAt: 2 },
    ]));
    const list = wishStore.read();
    expect(list.map((x) => x.id)).toEqual(["ok", "bad-advice"]);
    expect(list[0].advice?.action).toBe("wait");
    expect(list[1].advice).toBeNull();
  });
});

describe("scam QRs caught (Money kept)", () => {
  it("counts a payee and amount once, however often the same QR is checked", () => {
    recordQrCatch("Customer Care", 4999);
    recordQrCatch("customer care", 4999);
    recordQrCatch("Rahul", 12000);
    recordQrCatch("Rahul", null);
    const list = qrCatchStore.read();
    expect(list).toHaveLength(3);
    expect(qrCatchTotal(list)).toBe(16999);
  });
});
