"use client";

import { useMemo, useState } from "react";
import type { Flag } from "@/lib/api";
import { segments } from "@/lib/segments";

interface Props {
  text: string;
  flags: Flag[];
}

export default function HighlightedText({ text, flags }: Props) {
  const parts = useMemo(() => segments(text, flags), [text, flags]);
  const [active, setActive] = useState<number | null>(null);

  const activeFlag = parts.find((p) => p.kind === "flag" && p.index === active);

  return (
    <div>
      <p className="whitespace-pre-wrap break-words text-base leading-relaxed text-ink">
        {parts.map((part, i) =>
          part.kind === "plain" ? (
            <span key={i}>{part.text}</span>
          ) : (
            <button
              key={i}
              type="button"
              className="flag-mark"
              aria-expanded={active === part.index}
              style={{ animationDelay: `${300 + part.index * 350}ms` }}
              onClick={() => setActive((cur) => (cur === part.index ? null : part.index))}
            >
              {part.text}
            </button>
          ),
        )}
      </p>

      <div role="status" className="mt-3">
        {activeFlag && activeFlag.kind === "flag" && (
          <p className="rounded-2xl border border-rose-200 bg-rose-50/80 p-3.5 text-sm leading-relaxed text-ink">
            <span className="font-semibold text-scam">Why this is flagged: </span>
            {activeFlag.flag.reason}
          </p>
        )}
      </div>

      {parts.some((p) => p.kind === "flag") && (
        <p className="mt-2 text-xs text-mute">Tap a highlighted phrase to see why it was flagged.</p>
      )}
    </div>
  );
}
