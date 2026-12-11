"use client";

import type { Lang } from "@/lib/api";

const OPTIONS: { value: Lang; label: string }[] = [
  { value: "en", label: "English" },
  { value: "hinglish", label: "Hinglish" },
];

interface Props {
  value: Lang;
  onChange: (lang: Lang) => void;
}

export default function LangToggle({ value, onChange }: Props) {
  function onKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(e.key)) {
      e.preventDefault();
      const next = value === "en" ? "hinglish" : "en";
      onChange(next);
      const group = e.currentTarget.parentElement;
      requestAnimationFrame(() => {
        group?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
      });
    }
  }

  return (
    <div
      role="radiogroup"
      aria-label="Explanation language"
      className="inline-flex items-center rounded-full border border-white/15 bg-white/[0.07] p-1"
    >
      {OPTIONS.map((opt) => {
        const checked = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => onChange(opt.value)}
            onKeyDown={onKeyDown}
            className={`min-h-11 rounded-full px-4 text-sm font-semibold transition ${
              checked
                ? "bg-paper text-ink shadow-[0_6px_16px_rgba(10,14,8,0.3)]"
                : "text-onbg-soft hover:text-onbg"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
