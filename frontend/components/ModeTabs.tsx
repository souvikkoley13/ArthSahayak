"use client";

import { useRef } from "react";

export interface ModeOption<T extends string> {
  value: T;
  label: string;
  /** A small count shown next to the label (for example the number of wishlist items). */
  badge?: number | null;
}

interface Props<T extends string> {
  /** Accessible name of the group, e.g. "What to check". */
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: ModeOption<T>[];
  /** Ids of the matching tab panel (`${idPrefix}-panel`) and tabs (`${idPrefix}-tab-${value}`). */
  idPrefix: string;
}

/** The segmented switch under a page title (Message / UPI QR, Check / Wishlist): same glass pill as the language toggle. */
export default function ModeTabs<T extends string>({ label, value, onChange, options, idPrefix }: Props<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  function onKeyDown(e: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = options.length - 1;
    let next = index;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = index === last ? 0 : index + 1;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = index === 0 ? last : index - 1;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = last;
    else return;
    e.preventDefault();
    onChange(options[next].value);
    refs.current[next]?.focus();
  }

  return (
    <div role="tablist" aria-label={label} className="lg-chip inline-flex max-w-full flex-wrap items-center gap-1 rounded-full p-2">
      {options.map((opt, i) => {
        const selected = value === opt.value;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            id={`${idPrefix}-tab-${opt.value}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={`${idPrefix}-panel`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(opt.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={`inline-flex min-h-10 items-center gap-2 px-4 text-sm font-semibold transition ${
              selected
                ? "rounded-full border-2 border-[#12150f] bg-[#fffdf3] text-[#12150f] shadow-[2px_2px_0_#12150f]"
                : "rounded-full border-2 border-transparent text-[#333829] hover:text-[#12150f]"
            }`}
          >
            {opt.label}
            {opt.badge ? <span className="brut-tag brut-lime tabular-nums">{opt.badge}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
