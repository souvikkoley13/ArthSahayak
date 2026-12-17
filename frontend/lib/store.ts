/* A tiny localStorage-backed store with a React hook. The diary and the wishlist both keep their data only in this
   browser; this gives them one safe way to do it:
   - the value is parsed and validated once per change (the hook needs a stable reference between renders);
   - every component using the same key re-renders when it changes, in this tab and in other tabs;
   - when localStorage is blocked or full (private mode, quota) the data lives in memory for the visit, nothing throws;
   - on the server and during hydration the hook returns the empty value, so the HTML never disagrees with the browser. */

import { useSyncExternalStore } from "react";

export interface Store<T> {
  /** Current value (a stable reference until something changes). */
  read: () => T;
  /** Replace the value, persist it, tell every subscriber. */
  write: (next: T) => void;
  subscribe: (listener: () => void) => () => void;
  /** React hook: the current value, re-rendering on change. Empty value on the server. */
  useValue: () => T;
}

export function createStore<T>(key: string, empty: T, validate: (raw: unknown) => T): Store<T> {
  const listeners = new Set<() => void>();
  let cachedRaw: string | null | undefined;
  let cachedValue: T = empty;
  let memoryOnly = false; // storage refused a write: keep this visit's data here

  function emit() {
    listeners.forEach((l) => l());
  }

  function read(): T {
    if (typeof window === "undefined") return empty;
    let raw: string | null = null;
    if (memoryOnly) return cachedValue;
    try {
      raw = window.localStorage.getItem(key);
    } catch {
      memoryOnly = true;
      return cachedValue;
    }
    if (raw === cachedRaw) return cachedValue;
    cachedRaw = raw;
    try {
      cachedValue = raw === null ? empty : validate(JSON.parse(raw));
    } catch {
      cachedValue = empty; // corrupt data: start clean rather than crash the page
    }
    return cachedValue;
  }

  function write(next: T) {
    cachedValue = next;
    try {
      const raw = JSON.stringify(next);
      window.localStorage.setItem(key, raw);
      cachedRaw = raw;
      memoryOnly = false;
    } catch {
      memoryOnly = true;
    }
    emit();
  }

  function onStorage(e: StorageEvent) {
    if (e.key === key || e.key === null) emit();
  }

  function subscribe(listener: () => void) {
    listeners.add(listener);
    if (listeners.size === 1 && typeof window !== "undefined") window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0 && typeof window !== "undefined") window.removeEventListener("storage", onStorage);
    };
  }

  function useValue(): T {
    return useSyncExternalStore(subscribe, read, () => empty);
  }

  return { read, write, subscribe, useValue };
}

/** `JSON.parse` result -> array, dropping anything that is not an object (a hand-edited or old value). */
export function objectArray<T extends object>(raw: unknown): T[] {
  return Array.isArray(raw) ? (raw.filter((x) => x && typeof x === "object") as T[]) : [];
}
