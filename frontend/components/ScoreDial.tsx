"use client";

import { useEffect, useState } from "react";
import type { Band } from "@/lib/api";

const R = 50;
const CIRC = 2 * Math.PI * R;
const ARC = CIRC * 0.75; // 270° open arc gauge
const DURATION_MS = 900;

const LABEL: Record<Band, string> = {
  safe: "Looks safe",
  caution: "Caution, verify first",
  scam: "Likely scam",
};

const TEXT_CLASS: Record<Band, string> = {
  safe: "text-safe",
  caution: "text-caution",
  scam: "text-scam",
};

const PILL_CLASS: Record<Band, string> = {
  safe: "border-emerald-200 bg-emerald-50 text-safe",
  caution: "border-amber-200 bg-amber-50 text-caution",
  scam: "border-rose-200 bg-rose-50 text-scam",
};

interface Props {
  score: number;
  band: Band;
}

export default function ScoreDial({ score, band }: Props) {
  const target = Math.max(0, Math.min(100, score));
  const [shown, setShown] = useState(0);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // With reduced motion the duration collapses to zero, so the first frame
    // lands directly on the target instead of animating towards it.
    const duration = reduce ? 0 : DURATION_MS;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = duration === 0 ? 1 : Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3); // ease-out cubic
      setShown(target * eased);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);

  const filled = ARC * (shown / 100);
  const label = LABEL[band];

  return (
    <div className="flex flex-col items-center justify-center gap-3">
      <div
        role="img"
        aria-label={`Scam risk score ${Math.round(target)} out of 100. ${label}.`}
        className={`relative size-40 ${TEXT_CLASS[band]}`}
      >
        <svg viewBox="0 0 120 120" className="size-full rotate-[135deg]" aria-hidden="true">
          <circle
            cx="60"
            cy="60"
            r={R}
            fill="none"
            stroke="var(--color-line)"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={`${ARC} ${CIRC}`}
          />
          <circle
            cx="60"
            cy="60"
            r={R}
            fill="none"
            stroke="currentColor"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={`${filled} ${CIRC}`}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pt-1">
          <span className="text-4xl font-medium tracking-tight tabular-nums text-ink">
            {Math.round(shown)}
          </span>
          <span className="text-xs font-medium text-mute">out of 100</span>
        </div>
      </div>
      <span
        className={`inline-flex items-center rounded-full border px-3.5 py-1 text-sm font-semibold ${PILL_CLASS[band]}`}
      >
        {label}
      </span>
    </div>
  );
}
