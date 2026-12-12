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
      className="lg-chip inline-flex items-center gap-1 rounded-full p-2"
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
            className={`min-h-10 px-4 text-sm font-semibold transition ${
              checked
                ? "rounded-full border-2 border-[#12150f] bg-[#fffdf3] text-[#12150f] shadow-[2px_2px_0_#12150f]"
                : "rounded-full border-2 border-transparent text-[#333829] hover:text-[#12150f]"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
