import { beforeEach, describe, expect, it, vi } from "vitest";
import { createStore, objectArray } from "@/lib/store";
import { installBrowser, type MemoryStorage } from "./helpers";

let storage: MemoryStorage;
beforeEach(() => {
  storage = installBrowser();
});

const EMPTY: number[] = [];
const numbers = (raw: unknown) => (Array.isArray(raw) ? raw.filter((x): x is number => typeof x === "number") : EMPTY);

describe("createStore", () => {
  it("returns the empty value when nothing is saved, and a stable reference between reads", () => {
    const s = createStore<number[]>("k1", EMPTY, numbers);
    expect(s.read()).toBe(EMPTY);
    expect(s.read()).toBe(s.read());
  });

  it("writes JSON to localStorage, returns the same reference until the data changes, and tells subscribers", () => {
    const s = createStore<number[]>("k2", EMPTY, numbers);
    const seen = vi.fn();
    const off = s.subscribe(seen);
    s.write([1, 2, 3]);
    expect(JSON.parse(storage.getItem("k2") as string)).toEqual([1, 2, 3]);
    const first = s.read();
    expect(first).toEqual([1, 2, 3]);
    expect(s.read()).toBe(first);
    expect(seen).toHaveBeenCalledTimes(1);
    off();
    s.write([4]);
    expect(seen).toHaveBeenCalledTimes(1); // unsubscribed
  });

  it("validates what it reads: junk entries are dropped, corrupt JSON starts clean instead of crashing", () => {
    const s = createStore<number[]>("k3", EMPTY, numbers);
    storage.setItem("k3", JSON.stringify([1, "x", null, 2]));
    expect(s.read()).toEqual([1, 2]);
    storage.setItem("k3", "{not json");
    expect(s.read()).toBe(EMPTY);
  });

  it("picks up a change made in another tab (a different raw string)", () => {
    const s = createStore<number[]>("k4", EMPTY, numbers);
    s.write([1]);
    storage.setItem("k4", JSON.stringify([9, 9]));
    expect(s.read()).toEqual([9, 9]);
  });

  it("keeps the data in memory for the visit when storage refuses writes (private mode, full quota)", () => {
    const s = createStore<number[]>("k5", EMPTY, numbers);
    storage.failWrites = true;
    expect(() => s.write([7])).not.toThrow();
    expect(s.read()).toEqual([7]);
  });

  it("does not throw when storage cannot even be read", () => {
    const s = createStore<number[]>("k6", EMPTY, numbers);
    storage.failReads = true;
    expect(s.read()).toBe(EMPTY);
  });

  it("is the empty value on the server (no window)", () => {
    const s = createStore<number[]>("k7", EMPTY, numbers);
    delete (globalThis as { window?: unknown }).window;
    expect(s.read()).toBe(EMPTY);
  });
});

describe("objectArray", () => {
  it("keeps objects only", () => {
    expect(objectArray([{ a: 1 }, 3, null, "x", { b: 2 }])).toEqual([{ a: 1 }, { b: 2 }]);
    expect(objectArray("nope")).toEqual([]);
  });
});
