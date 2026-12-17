/* Wishlist: things the student almost bought wait here for 48 days, each with a "best time to buy" call and a plain line
   on when its price is usually lowest, from the same price engine as Before you buy (price check, six-month history,
   next big sale). Forty-eight days is long enough to reach the next big sale and for the urge to fade. Stored only in
   this browser. There is no live price tracking: the usual price is a curated or AI-estimated range, and "Update price"
   re-runs the check on the price the student types or reads from a new screenshot. */

import type { BuyResponse } from "@/lib/api";
import { addDays, todayIso } from "@/lib/diary";
import { createStore, objectArray } from "@/lib/store";

export type WishStatus = "waiting" | "ready" | "bought" | "dropped";

export interface WishAdvice {
  action: "skip" | "careful" | "buy_now" | "wait" | "ok" | "unknown";
  headline: string;
  detail: string;
}

export interface WishSale {
  name: string;
  /** YYYY-MM-DD, worked out when the item was saved (today + days away). */
  startsOn: string;
  onNow: boolean;
}

export interface WishItem {
  id: string;
  name: string;
  price: number;
  mrp?: number | null;
  store: string;
  addedAt: number; // ms
  readyAt: number; // ms
  usual?: number | null; // the product's usual price, when we know it
  lowest?: { label: string; price: number } | null; // the cheapest month in the six-month history, when we have one
  advice?: WishAdvice | null;
  sale?: WishSale | null;
  lastPrice?: number; // the price typed in "Update price"
  lastCheckedAt?: number;
  done?: "bought" | "dropped";
  doneAt?: number;
}

export const COOL_OFF_DAYS = 48;
export const COOL_OFF_MS = COOL_OFF_DAYS * 24 * 60 * 60 * 1000;
/** `?fast=1` makes the wait one minute, so the demo can show an item turning ready. */
export const FAST_MS = 60 * 1000;

const ACTIONS = new Set(["skip", "careful", "buy_now", "wait", "ok", "unknown"]);
const EMPTY: WishItem[] = [];

function validate(raw: unknown): WishItem[] {
  const out: WishItem[] = [];
  for (const e of objectArray<Record<string, unknown>>(raw)) {
    const price = Number(e.price);
    const addedAt = Number(e.addedAt);
    const readyAt = Number(e.readyAt);
    if (typeof e.id !== "string" || typeof e.name !== "string" || !(price > 0) || !Number.isFinite(addedAt) || !Number.isFinite(readyAt)) continue;
    const a = e.advice as Record<string, unknown> | null | undefined;
    const s = e.sale as Record<string, unknown> | null | undefined;
    const lo = e.lowest as Record<string, unknown> | null | undefined;
    out.push({
      id: e.id,
      name: e.name.slice(0, 120),
      price,
      mrp: typeof e.mrp === "number" ? e.mrp : null,
      store: typeof e.store === "string" ? e.store : "",
      addedAt,
      readyAt,
      usual: typeof e.usual === "number" ? e.usual : null,
      lowest: lo && typeof lo.label === "string" && Number(lo.price) > 0 ? { label: lo.label.slice(0, 12), price: Number(lo.price) } : null,
      advice:
        a && typeof a.headline === "string" && typeof a.detail === "string" && ACTIONS.has(String(a.action))
          ? { action: a.action as WishAdvice["action"], headline: a.headline, detail: a.detail }
          : null,
      sale:
        s && typeof s.name === "string" && typeof s.startsOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.startsOn)
          ? { name: s.name, startsOn: s.startsOn, onNow: s.onNow === true }
          : null,
      ...(typeof e.lastPrice === "number" ? { lastPrice: e.lastPrice } : {}),
      ...(typeof e.lastCheckedAt === "number" ? { lastCheckedAt: e.lastCheckedAt } : {}),
      ...(e.done === "bought" || e.done === "dropped" ? { done: e.done, doneAt: Number(e.doneAt) || undefined } : {}),
    });
  }
  return out;
}

export const wishStore = createStore<WishItem[]>("arth.wishlist.v1", EMPTY, validate);

/* ---------- from a Before-you-buy answer to what a wishlist item remembers ---------- */

export interface Snapshot {
  usual: number | null;
  lowest: { label: string; price: number } | null;
  advice: WishAdvice | null;
  sale: WishSale | null;
}

export function snapshotOf(result: BuyResponse | null | undefined, today = todayIso()): Snapshot {
  const ns = result?.next_sale ?? result?.trend?.next_sale ?? null;
  return {
    usual: result?.price_check?.typical ?? null,
    lowest: result?.trend?.lowest ? { label: result.trend.lowest.label, price: result.trend.lowest.price } : null,
    advice: result?.advice ? { action: result.advice.action, headline: result.advice.headline, detail: result.advice.detail } : null,
    sale: ns ? { name: ns.name, startsOn: addDays(today, ns.in_days), onNow: ns.on_now } : null,
  };
}

export function addWish(input: {
  name: string;
  price: number;
  mrp?: number | null;
  store?: string;
  result?: BuyResponse | null;
  fast?: boolean;
}): WishItem {
  const now = Date.now();
  const item: WishItem = {
    id: `${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    name: input.name.trim().slice(0, 120),
    price: Math.round(input.price),
    mrp: input.mrp ?? null,
    store: input.store && input.store !== "other" ? input.store : "",
    addedAt: now,
    readyAt: now + (input.fast ? FAST_MS : COOL_OFF_MS),
    ...snapshotOf(input.result),
  };
  wishStore.write([item, ...wishStore.read()]);
  return item;
}

export function statusOf(item: WishItem, now = Date.now()): WishStatus {
  if (item.done) return item.done;
  return now >= item.readyAt ? "ready" : "waiting";
}

export function markWish(id: string, done: "bought" | "dropped"): WishItem[] {
  const items = wishStore.read().map((it) => (it.id === id ? { ...it, done, doneAt: Date.now() } : it));
  wishStore.write(items);
  return items;
}

export function removeWish(id: string): WishItem[] {
  const items = wishStore.read().filter((it) => it.id !== id);
  wishStore.write(items);
  return items;
}

/** "Update price": remember today's price and refresh the advice from a new check, when there is one. */
export function updatePrice(id: string, newPrice: number, result?: BuyResponse | null): WishItem[] {
  const items = wishStore.read().map((it) => {
    if (it.id !== id) return it;
    const fresh = result ? snapshotOf(result) : null;
    return {
      ...it,
      lastPrice: Math.round(newPrice),
      lastCheckedAt: Date.now(),
      usual: fresh?.usual ?? it.usual,
      lowest: fresh?.lowest ?? it.lowest,
      advice: fresh?.advice ?? it.advice,
      sale: fresh?.sale ?? it.sale,
    };
  });
  wishStore.write(items);
  return items;
}

/** How the price moved since the item was saved (after "Update price"). Negative `diff` = cheaper now. */
export function priceMove(item: WishItem): { diff: number; pct: number } | null {
  if (item.lastPrice === undefined || item.lastPrice === item.price) return null;
  const diff = item.lastPrice - item.price;
  return { diff, pct: Math.round((100 * diff) / item.price) };
}

/* ---------- numbers and timing ---------- */

/** Money kept because the student waited and then dropped the item. */
export function savedByWaiting(items: WishItem[]): number {
  return items.filter((it) => it.done === "dropped").reduce((sum, it) => sum + it.price, 0);
}

export function openCount(items: WishItem[]): number {
  return items.filter((it) => !it.done).length;
}

export function timeLeft(item: WishItem, now = Date.now()): string {
  const ms = Math.max(0, item.readyAt - now);
  const d = Math.floor(ms / 86_400_000);
  const h = Math.floor((ms % 86_400_000) / 3_600_000);
  const m = Math.ceil((ms % 3_600_000) / 60_000);
  if (d >= 1) return h > 0 ? `${d} ${d === 1 ? "day" : "days"} ${h} h left` : `${d} ${d === 1 ? "day" : "days"} left`;
  if (h >= 1) return `${h} h ${m === 60 ? 59 : m} min left`;
  return `${Math.max(1, m)} min left`;
}

export interface BestTime {
  tone: "red" | "yellow" | "lime" | "white";
  label: string;
  headline: string;
  detail: string;
  /** Plain lines on when this product's price is usually lowest. Never empty: with no data it says so and names the big sales. */
  lowest: string[];
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function fmtDate(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

const rupees = (n: number) => `\u20B9${Math.round(n).toLocaleString("en-IN")}`;

function daysFrom(today: string, iso: string): number {
  const [y1, m1, d1] = today.split("-").map(Number);
  const [y2, m2, d2] = iso.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

/** When is this price usually lowest? From the next big sale and the six-month history saved with the item. */
export function lowestLines(item: WishItem, today = todayIso()): string[] {
  const out: string[] = [];
  const sale = item.sale;
  if (sale) {
    const days = daysFrom(today, sale.startsOn);
    if (sale.onNow || days <= 0) {
      out.push(`${sale.name} are on around now, which is when prices are usually lowest.`);
    } else {
      const afterWait = item.readyAt > 0 && sale.startsOn > todayIso(new Date(item.readyAt));
      out.push(
        `Prices are usually lowest during ${sale.name}, around ${fmtDate(sale.startsOn)} (about ${days} ${days === 1 ? "day" : "days"} away).` +
          (afterWait ? " That is after your 48 days are up." : ""),
      );
    }
  }
  const lo = item.lowest;
  if (lo && item.usual) {
    out.push(
      lo.price < item.usual * 0.97
        ? `Over the last 6 months the usual price was lowest in ${lo.label}, about ${rupees(lo.price)} (${rupees(item.usual)} now).`
        : "The usual price is at its lowest of the last 6 months right now.",
    );
  }
  if (out.length === 0) {
    out.push("We don't have a price history for this one. Prices in India are usually lowest during the big sales: Republic Day, Prime Day, Big Billion Days, Diwali and Black Friday.");
  }
  return out;
}

/** The "best time to buy" call for a wishlist item, from the advice and the next big sale saved with it. */
export function bestTime(item: WishItem, today = todayIso()): BestTime {
  const lowest = lowestLines(item, today);
  const a = item.advice;
  if (!a || a.action === "unknown") {
    return {
      tone: "white", label: "Compare", headline: "Not enough data to time this",
      detail: "We don't know this product's usual price. Compare a few stores before you decide.", lowest,
    };
  }
  if (a.action === "wait" && item.sale) {
    if (item.sale.onNow || daysFrom(today, item.sale.startsOn) <= 0) {
      return { tone: "yellow", label: "Wait", headline: `${item.sale.name} are on around now`, detail: "Compare prices on two or three stores today: sale prices are usually the lowest of the year.", lowest };
    }
    return {
      tone: "yellow", label: "Wait", headline: `Wait for ${item.sale.name}`,
      detail: "If it isn't urgent, wait and compare prices on a few stores then.", lowest,
    };
  }
  const tone = a.action === "skip" || a.action === "careful" ? "red" : a.action === "wait" ? "yellow" : "lime";
  const label = { skip: "Skip", careful: "Careful", buy_now: "Buy soon", wait: "Wait", ok: "Fine" }[a.action];
  return { tone, label, headline: a.headline, detail: a.detail, lowest };
}

/* ---------- calendar reminder ---------- */

const icsText = (s: string) => s.replace(/\\/g, "\\\\").replace(/[;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, "\\n");
const icsStamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** A calendar file with one reminder for the end of the cool-off and, when the advice is "wait", one for the sale. */
export function reminderIcs(item: WishItem, today = todayIso()): string {
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ArthSahayak//Wishlist//EN",
    "BEGIN:VEVENT",
    `UID:${item.id}-decide@arthsahayak`,
    `DTSTAMP:${icsStamp(Date.now())}`,
    `DTSTART:${icsStamp(item.readyAt)}`,
    `DTEND:${icsStamp(item.readyAt + 15 * 60_000)}`,
    `SUMMARY:${icsText(`Still want ${item.name} for ₹${item.price}?`)}`,
    "DESCRIPTION:Your 48-day wait on ArthSahayak is over. Decide: buy it or drop it.",
    "END:VEVENT",
  ];
  if (item.advice?.action === "wait" && item.sale && !item.sale.onNow && item.sale.startsOn > today) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${item.id}-sale@arthsahayak`,
      `DTSTAMP:${icsStamp(Date.now())}`,
      `DTSTART;VALUE=DATE:${item.sale.startsOn.replace(/-/g, "")}`,
      `SUMMARY:${icsText(`${item.sale.name}: check ${item.name}`)}`,
      "DESCRIPTION:The big sale you were waiting for usually starts around now. Compare prices on a few stores before you buy.",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

export function downloadIcs(item: WishItem): void {
  const url = URL.createObjectURL(new Blob([reminderIcs(item)], { type: "text/calendar" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "arthsahayak-reminder.ics";
  a.click();
  URL.revokeObjectURL(url);
}
