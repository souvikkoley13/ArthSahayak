/* "Money kept": a small local ledger of scam QR codes the student checked and did not scan, shown on the diary beside
   what the wishlist saved. Only this browser holds it. The amount is what the QR would have taken, as filled in the QR. */

import { createStore, objectArray } from "@/lib/store";

export interface QrCatch {
  id: string;
  at: number;
  payee: string;
  /** What the QR would have taken, or null when no amount was filled in. */
  amount: number | null;
}

const EMPTY: QrCatch[] = [];

export const qrCatchStore = createStore<QrCatch[]>("arth.qrcaught.v1", EMPTY, (raw) =>
  objectArray<Record<string, unknown>>(raw)
    .filter((e) => typeof e.id === "string" && Number.isFinite(Number(e.at)))
    .map((e) => ({
      id: String(e.id),
      at: Number(e.at),
      payee: typeof e.payee === "string" ? e.payee.slice(0, 80) : "",
      amount: typeof e.amount === "number" && e.amount > 0 ? e.amount : null,
    })),
);

/** Remember a scam QR once per payee + amount (checking the same QR twice must not double the total). */
export function recordQrCatch(payee: string, amount: number | null): void {
  const id = `${payee.toLowerCase()}|${amount ?? ""}`;
  const all = qrCatchStore.read();
  if (all.some((c) => c.id === id)) return;
  qrCatchStore.write([{ id, at: Date.now(), payee, amount }, ...all].slice(0, 200));
}

export function qrCatchTotal(list: QrCatch[]): number {
  return list.reduce((s, c) => s + (c.amount ?? 0), 0);
}
