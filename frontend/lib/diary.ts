/* Money diary: entries and the student's plan ("I have ₹1,800 for 12 days"). Everything lives only in this browser
   (localStorage); no account, no server copy. The maths is plain functions so it can be tested. */

import type { SpendCategory, SpendEntry } from "@/lib/api";
import { createStore, objectArray } from "@/lib/store";

export interface DiaryEntry extends Omit<SpendEntry, "source"> {
  id: string;
  /** Added by "Load Priya's week", so "Clear sample" removes only those. */
  demo?: boolean;
}

/** "I have `amount` rupees for `days` days, starting on `start`" (YYYY-MM-DD, the student's own date). */
export interface Plan {
  amount: number;
  days: number;
  start: string;
}

export const CATEGORY_LABEL: Record<SpendCategory, string> = {
  food: "Food",
  travel: "Travel",
  study: "Study",
  phone: "Phone & data",
  fun: "Fun",
  shopping: "Shopping",
  rent: "Rent & PG",
  health: "Health",
  other: "Other",
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/* ---------- dates (local time, so 11:30 PM in India is still "today") ---------- */

export function todayIso(d = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function parseIso(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d, 12); // noon: immune to daylight-saving shifts
}

export function addDays(iso: string, n: number): string {
  const d = parseIso(iso);
  d.setDate(d.getDate() + n);
  return todayIso(d);
}

/** Whole days from `a` to `b` (negative when b is earlier). */
export function daysBetween(a: string, b: string): number {
  return Math.round((parseIso(b).getTime() - parseIso(a).getTime()) / 86_400_000);
}

/* ---------- storage ---------- */

const EMPTY: DiaryEntry[] = [];

function validateEntries(raw: unknown): DiaryEntry[] {
  const out: DiaryEntry[] = [];
  for (const e of objectArray<Record<string, unknown>>(raw)) {
    const amount = Number(e.amount);
    if (typeof e.id !== "string" || typeof e.item !== "string" || !Number.isFinite(amount) || amount <= 0) continue;
    if (typeof e.date !== "string" || !ISO.test(e.date)) continue;
    const category = (typeof e.category === "string" && e.category in CATEGORY_LABEL ? e.category : "other") as SpendCategory;
    out.push({
      id: e.id,
      item: e.item.slice(0, 80),
      amount,
      category,
      date: e.date,
      kind: e.kind === "income" ? "income" : "spend",
      ...(e.demo === true ? { demo: true } : {}),
    });
  }
  return out;
}

function validatePlan(raw: unknown): Plan | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Record<string, unknown>;
  const amount = Number(p.amount);
  const days = Number(p.days);
  if (!(amount > 0) || !(days >= 1) || days > 366 || typeof p.start !== "string" || !ISO.test(p.start)) return null;
  return { amount: Math.round(amount), days: Math.round(days), start: p.start };
}

export const diaryStore = createStore<DiaryEntry[]>("arth.diary.v1", EMPTY, validateEntries);
export const planStore = createStore<Plan | null>("arth.diary.plan.v1", null, validatePlan);

let counter = 0;
function newId(): string {
  counter += 1;
  return `${Date.now().toString(36)}-${counter}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Newest first. Returns the new list. */
export function addEntries(list: Omit<DiaryEntry, "id">[]): DiaryEntry[] {
  const added = list.map((e) => ({ ...e, id: newId() }));
  const all = [...added, ...diaryStore.read()];
  diaryStore.write(all);
  return all;
}

export function deleteEntry(id: string): DiaryEntry[] {
  const all = diaryStore.read().filter((e) => e.id !== id);
  diaryStore.write(all);
  return all;
}

export function setPlan(amount: number, days: number, start = todayIso()): Plan | null {
  const plan = validatePlan({ amount, days, start });
  planStore.write(plan);
  return plan;
}

export function clearPlan(): void {
  planStore.write(null);
}

/* ---------- the sample week ("Load Priya's week") ---------- */

type Draft = Omit<DiaryEntry, "id">;

/** Priya: ₹1,800 for 12 days, six days in. Dates are relative to `today`, so it always looks current. */
export function priyaWeek(today = todayIso()): { plan: Plan; entries: Draft[] } {
  const e = (back: number, item: string, amount: number, category: SpendCategory): Draft => ({
    item, amount, category, date: addDays(today, -back), kind: "spend", demo: true,
  });
  return {
    plan: { amount: 1800, days: 12, start: addDays(today, -5) },
    entries: [
      e(5, "chai", 20, "food"), e(5, "auto", 60, "travel"), e(5, "canteen lunch", 90, "food"),
      e(4, "recharge", 299, "phone"),
      e(3, "xerox", 40, "study"), e(3, "canteen lunch", 80, "food"), e(3, "auto", 60, "travel"),
      e(2, "movie", 250, "fun"),
      e(1, "chai", 20, "food"), e(1, "mess dinner", 70, "food"), e(1, "auto", 60, "travel"),
      e(0, "chai", 20, "food"), e(0, "canteen lunch", 80, "food"),
    ],
  };
}

export function loadPriyaWeek(today = todayIso()): void {
  const { plan, entries } = priyaWeek(today);
  addEntries(entries);
  planStore.write(plan);
}

export function hasSample(entries: DiaryEntry[]): boolean {
  return entries.some((e) => e.demo);
}

export function clearSample(): void {
  diaryStore.write(diaryStore.read().filter((e) => !e.demo));
}

/* ---------- the numbers on screen ---------- */

export interface PlanSummary {
  amount: number;
  days: number;
  start: string;
  spent: number;
  left: number;
  /** Days of the plan left, counting today. 0 once the plan has ended. */
  daysLeft: number;
  ended: boolean;
  /** What you can spend today and still last: (money not yet spent before today) / days left. Never below 0. */
  perDay: number;
  /** perDay minus what was spent today; negative = over today's share. */
  todayLeft: number;
  avgPerDay: number;
  /** Only with 2+ days of data: how many days the money lasts at the pace so far, and how far short that is. */
  lastsDays: number | null;
  shortBy: number | null;
}

export interface Summary {
  today: number;
  week: number;
  income: number;
  /** Last 7 days by category, biggest first. */
  categories: [SpendCategory, number][];
  plan: PlanSummary | null;
}

const sum = (list: DiaryEntry[]) => list.reduce((s, e) => s + e.amount, 0);

export function summarise(entries: DiaryEntry[], plan: Plan | null, today = todayIso()): Summary {
  const from = addDays(today, -6);
  const spends = entries.filter((e) => e.kind === "spend" && e.date <= today);
  const week = spends.filter((e) => e.date >= from);
  const byCategory = new Map<SpendCategory, number>();
  for (const e of week) byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + e.amount);

  let planSummary: PlanSummary | null = null;
  if (plan) {
    const elapsed = Math.max(0, daysBetween(plan.start, today));
    const daysLeft = Math.max(0, plan.days - elapsed);
    const inPlan = spends.filter((e) => e.date >= plan.start);
    const spent = sum(inPlan);
    const spentBeforeToday = sum(inPlan.filter((e) => e.date < today));
    const spentToday = spent - spentBeforeToday;
    const perDay = daysLeft > 0 ? Math.max(0, (plan.amount - spentBeforeToday) / daysLeft) : 0;
    const avgPerDay = spent / (elapsed + 1);
    const enoughData = elapsed >= 1 && avgPerDay > 0;
    const lastsDays = enoughData ? Math.floor(plan.amount / avgPerDay) : null;
    planSummary = {
      ...plan,
      spent,
      left: plan.amount - spent,
      daysLeft,
      ended: daysLeft === 0,
      perDay,
      todayLeft: perDay - spentToday,
      avgPerDay,
      lastsDays,
      shortBy: lastsDays !== null && lastsDays < plan.days ? plan.days - lastsDays : null,
    };
  }

  return {
    today: sum(spends.filter((e) => e.date === today)),
    week: sum(week),
    income: sum(entries.filter((e) => e.kind === "income" && e.date >= from && e.date <= today)),
    categories: [...byCategory.entries()].sort((a, b) => b[1] - a[1]),
    plan: planSummary,
  };
}

/* ---------- export ---------- */

export function toCsv(entries: DiaryEntry[]): string {
  // A cell starting with = + - @ is treated as a formula by spreadsheets: prefix it so typed text can't run.
  const q = (s: string) => `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
  const rows = entries.map((e) => [e.date, q(e.item), e.amount, e.category, e.kind].join(","));
  return ["date,item,amount,category,kind", ...rows].join("\n");
}

export function downloadCsv(entries: DiaryEntry[]): void {
  const url = URL.createObjectURL(new Blob([toCsv(entries)], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `money-diary-${todayIso()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
