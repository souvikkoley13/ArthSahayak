"use client";

import { useEffect, useState } from "react";
import type { Band } from "@/lib/api";

const R = 50;
const CIRC = 2 * Math.PI * R;
const ARC = CIRC * 0.75; // 270° open arc gauge
/* The gauge is ten blocks, one per 10 points, like the signal bars. */
const SEGMENTS = 10;
const GAP = 5; // between blocks, along the arc
const SEG = (ARC - (SEGMENTS - 1) * GAP) / SEGMENTS; // length of one outlined block
const EDGE = 1.7; // thickness of the black outline along the arc, per side
const INNER = SEG - 2 * EDGE; // length of the coloured part of a block
/* dash pattern for the outline: ten blocks, then a gap long enough to hide the rest of the circle */
const OUTLINE_DASH = Array.from({ length: SEGMENTS }, (_, i) => `${SEG} ${i < SEGMENTS - 1 ? GAP : CIRC}`).join(" ");
const PAPER_DASH = Array.from({ length: SEGMENTS }, (_, i) => `${INNER} ${i < SEGMENTS - 1 ? GAP + 2 * EDGE : CIRC}`).join(" ");
const DURATION_MS = 900;

const LABEL: Record<Band, string> = {
  safe: "Looks safe",
  caution: "Caution, verify first",
  scam: "Likely scam",
};

const BRUT_FILL: Record<Band, string> = {
  safe: "var(--brut-lime)",
  caution: "var(--brut-yellow)",
  scam: "var(--brut-red)",
};

const STAMP_CLASS: Record<Band, string> = {
  safe: "brut-lime",
  caution: "brut-yellow",
  scam: "brut-red",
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

  const label = LABEL[band];

  return (
    <div className="flex flex-col items-center justify-center gap-4">
      <div
        role="img"
        aria-label={`Scam risk score ${Math.round(target)} out of 100. ${label}.`}
        className="relative size-44"
      >
        <svg viewBox="0 0 120 120" className="size-full rotate-[135deg]" aria-hidden="true">
          {/* each block: a black outline, a paper track, then the flat colour filling up with the score */}
          <circle cx="60" cy="60" r={R} fill="none" stroke="var(--brut-ink)" strokeWidth="14" strokeDasharray={OUTLINE_DASH} />
          <circle
            cx="60"
            cy="60"
            r={R}
            fill="none"
            stroke="var(--brut-paper)"
            strokeWidth="10.5"
            strokeDasharray={PAPER_DASH}
            strokeDashoffset={-EDGE}
          />
          {Array.from({ length: SEGMENTS }, (_, i) => {
            const part = Math.max(0, Math.min(1, (shown / 100) * SEGMENTS - i));
            if (part <= 0) return null;
            return (
              <circle
                key={i}
                cx="60"
                cy="60"
                r={R}
                fill="none"
                stroke={BRUT_FILL[band]}
                strokeWidth="10.5"
                strokeDasharray={`${INNER * part} ${CIRC}`}
                strokeDashoffset={-(i * (SEG + GAP) + EDGE)}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pt-1">
          <span className="brut-num text-[3.4rem] tabular-nums">{Math.round(shown)}</span>
          <span className="mt-1 text-xs font-bold uppercase tracking-wider text-mute">out of 100</span>
        </div>
      </div>
      <span className={`brut-stamp ${STAMP_CLASS[band]}`}>{label}</span>
    </div>
  );
}
