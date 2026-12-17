import { beforeEach, describe, expect, it } from "vitest";
import {
  addDays, addEntries, clearPlan, clearSample, daysBetween, deleteEntry, diaryStore, hasSample, loadPriyaWeek,
  planStore, priyaWeek, setPlan, summarise, toCsv, todayIso, type DiaryEntry,
} from "@/lib/diary";
import { installBrowser, type MemoryStorage } from "./helpers";

let storage: MemoryStorage;
beforeEach(() => {
  storage = installBrowser();
});

const TODAY = "2026-12-16";
const entry = (over: Partial<DiaryEntry> & Pick<DiaryEntry, "item" | "amount" | "date">): DiaryEntry => ({
  id: Math.random().toString(36), category: "food", kind: "spend", ...over,
});

describe("dates", () => {
  it("todayIso is the local calendar date, zero padded", () => {
    expect(todayIso(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05"); // 11:59 PM is still the 5th
  });

  it("addDays crosses months, years and a leap day", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
    expect(addDays("2026-12-16", -6)).toBe("2026-12-10");
  });

  it("daysBetween counts whole days, both ways", () => {
    expect(daysBetween("2026-12-11", "2026-12-16")).toBe(5);
    expect(daysBetween("2026-12-16", "2026-12-11")).toBe(-5);
    expect(daysBetween("2026-12-16", "2026-12-16")).toBe(0);
    expect(daysBetween("2026-10-24", "2026-10-26")).toBe(2); // across the end of daylight saving elsewhere: still whole days
  });
});

describe("Priya's sample week", () => {
  const { plan, entries } = priyaWeek(TODAY);

  it("is ₹1,800 for 12 days, six days in, dated relative to today", () => {
    expect(plan).toEqual({ amount: 1800, days: 12, start: "2026-12-11" });
    expect(entries.every((e) => e.demo && e.kind === "spend" && e.date >= plan.start && e.date <= TODAY)).toBe(true);
    expect(entries.reduce((s, e) => s + e.amount, 0)).toBe(1149);
  });

  it("gives the numbers the story uses", () => {
    const s = summarise(entries.map((e, i) => ({ ...e, id: String(i) })), plan, TODAY);
    expect(s.today).toBe(100);
    expect(s.week).toBe(1149);
    expect(s.categories[0]).toEqual(["food", 380]);
    expect(s.categories.map((c) => c[0])).toEqual(["food", "phone", "fun", "travel", "study"]);
    expect(s.plan).toMatchObject({ spent: 1149, left: 651, daysLeft: 7, ended: false, lastsDays: 9, shortBy: 3 });
    expect(Math.round(s.plan!.perDay)).toBe(107); // (1,800 - 1,049 before today) / 7 days left
    expect(Math.round(s.plan!.todayLeft)).toBe(7);
    expect(Math.round(s.plan!.avgPerDay)).toBe(192);
  });
});

describe("summarise", () => {
  it("without a plan it still gives today, the last 7 days and the categories", () => {
    const list = [
      entry({ item: "chai", amount: 20, date: TODAY }),
      entry({ item: "auto", amount: 60, date: "2026-12-10", category: "travel" }), // day 7: still in
      entry({ item: "old", amount: 999, date: "2026-12-09" }), // day 8: out
      entry({ item: "tomorrow", amount: 5, date: "2026-12-17" }), // not yet
    ];
    const s = summarise(list, null, TODAY);
    expect(s).toMatchObject({ today: 20, week: 80, plan: null });
    expect(s.categories).toEqual([["travel", 60], ["food", 20]]);
  });

  it("money in is shown but never counted as spending", () => {
    const list = [
      entry({ item: "chai", amount: 20, date: TODAY }),
      entry({ item: "money received", amount: 500, date: TODAY, kind: "income", category: "other" }),
    ];
    const s = summarise(list, null, TODAY);
    expect(s.week).toBe(20);
    expect(s.income).toBe(500);
  });

  it("the first day of a plan has no pace yet (one day of data proves nothing)", () => {
    const s = summarise([entry({ item: "lunch", amount: 500, date: TODAY })], { amount: 1800, days: 12, start: TODAY }, TODAY);
    expect(s.plan).toMatchObject({ daysLeft: 12, spent: 500, lastsDays: null, shortBy: null });
    expect(Math.round(s.plan!.perDay)).toBe(150); // nothing spent before today: 1,800 / 12
    expect(Math.round(s.plan!.todayLeft)).toBe(-350);
  });

  it("a plan that is going fine has no 'short by' message", () => {
    const list = [entry({ item: "x", amount: 100, date: "2026-12-15" }), entry({ item: "y", amount: 100, date: TODAY })];
    const s = summarise(list, { amount: 1800, days: 12, start: "2026-12-15" }, TODAY);
    expect(s.plan!.shortBy).toBeNull();
    expect(s.plan!.lastsDays).toBe(18);
  });

  it("overspending shows as negative money left, never a crash", () => {
    const s = summarise([entry({ item: "phone", amount: 2500, date: TODAY })], { amount: 1800, days: 12, start: TODAY }, TODAY);
    expect(s.plan!.left).toBe(-700);
  });

  it("a plan that has run its days is marked ended and stops suggesting a daily amount", () => {
    const s = summarise([], { amount: 1800, days: 12, start: "2026-11-01" }, TODAY);
    expect(s.plan).toMatchObject({ ended: true, daysLeft: 0, perDay: 0 });
  });

  it("a plan that starts in the future is not started yet, with all its days left", () => {
    const s = summarise([], { amount: 900, days: 9, start: "2026-12-20" }, TODAY);
    expect(s.plan).toMatchObject({ daysLeft: 9, spent: 0, ended: false });
    expect(Math.round(s.plan!.perDay)).toBe(100);
  });
});

describe("saving, deleting and the plan", () => {
  it("addEntries puts the newest first and persists, deleteEntry removes one", () => {
    addEntries([{ item: "chai", amount: 20, category: "food", date: TODAY, kind: "spend" }]);
    const all = addEntries([{ item: "auto", amount: 60, category: "travel", date: TODAY, kind: "spend" }]);
    expect(all.map((e) => e.item)).toEqual(["auto", "chai"]);
    expect(new Set(all.map((e) => e.id)).size).toBe(2);
    expect(JSON.parse(storage.getItem("arth.diary.v1") as string)).toHaveLength(2);
    expect(deleteEntry(all[0].id).map((e) => e.item)).toEqual(["chai"]);
  });

  it("setPlan validates (bad numbers are refused) and clearPlan removes it", () => {
    expect(setPlan(1800, 12, TODAY)).toEqual({ amount: 1800, days: 12, start: TODAY });
    expect(planStore.read()).toEqual({ amount: 1800, days: 12, start: TODAY });
    expect(setPlan(0, 12, TODAY)).toBeNull();
    expect(planStore.read()).toBeNull();
    expect(setPlan(1800, 0, TODAY)).toBeNull();
    expect(setPlan(1800, 400, TODAY)).toBeNull();
    setPlan(1800, 12, TODAY);
    clearPlan();
    expect(planStore.read()).toBeNull();
  });

  it("loading the sample adds its entries and plan; clearing it keeps the student's own entries", () => {
    addEntries([{ item: "my chai", amount: 15, category: "food", date: TODAY, kind: "spend" }]);
    loadPriyaWeek(TODAY);
    expect(hasSample(diaryStore.read())).toBe(true);
    expect(planStore.read()).toMatchObject({ amount: 1800, days: 12 });
    clearSample();
    expect(diaryStore.read().map((e) => e.item)).toEqual(["my chai"]);
    expect(hasSample(diaryStore.read())).toBe(false);
  });
});

describe("stored data is validated on the way in", () => {
  it("drops broken rows, fixes unknown categories and dates, keeps good ones", () => {
    storage.setItem("arth.diary.v1", JSON.stringify([
      { id: "a", item: "ok", amount: 10, category: "food", date: TODAY, kind: "spend" },
      { id: "b", item: "weird category", amount: 10, category: "spaceships", date: TODAY, kind: "other" },
      { id: "c", item: "no amount", amount: 0, category: "food", date: TODAY },
      { id: "d", item: "bad date", amount: 5, category: "food", date: "yesterday" },
      { item: "no id", amount: 5, category: "food", date: TODAY },
      "garbage",
    ]));
    expect(diaryStore.read().map((e) => [e.id, e.category, e.kind])).toEqual([["a", "food", "spend"], ["b", "other", "spend"]]);
  });

  it("refuses a hand-edited plan with nonsense numbers", () => {
    storage.setItem("arth.diary.plan.v1", JSON.stringify({ amount: -5, days: 12, start: TODAY }));
    expect(planStore.read()).toBeNull();
  });
});

describe("CSV export", () => {
  it("has a header, quotes the item and doubles inner quotes", () => {
    const csv = toCsv([entry({ item: 'chai "special"', amount: 20, date: TODAY })]);
    expect(csv.split("\n")[0]).toBe("date,item,amount,category,kind");
    expect(csv).toContain('"chai ""special"""');
  });

  it("stops a typed item from running as a spreadsheet formula", () => {
    expect(toCsv([entry({ item: "=HYPERLINK(\"http://evil\")", amount: 1, date: TODAY })])).toContain("\"'=HYPERLINK");
    expect(toCsv([entry({ item: "+91 98765", amount: 1, date: TODAY })])).toContain("\"'+91");
  });
});
