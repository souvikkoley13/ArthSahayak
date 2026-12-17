"use client";

import { useEffect, useState } from "react";

const TEXT_STEPS = [
  "Reading the message",
  "Checking links and domain age",
  "Looking for scam patterns",
  "Scoring",
];

const IMAGE_STEPS = [
  "Reading the screenshot",
  "Checking links and domain age",
  "Looking for scam patterns",
  "Scoring",
];

interface Props {
  /** Use the screenshot pipeline steps instead of the text ones. */
  image?: boolean;
}

export default function LoadingSteps({ image = false }: Props) {
  const steps = image ? IMAGE_STEPS : TEXT_STEPS;
  const [active, setActive] = useState(0);
  const [stepsFor, setStepsFor] = useState(image);

  // Restart the counter when the pipeline switches. Adjusting state during
  // render (React's recommended alternative to setState inside an effect)
  // re-runs this component immediately, before anything is painted.
  if (stepsFor !== image) {
    setStepsFor(image);
    setActive(0);
  }

  useEffect(() => {
    const id = setInterval(() => {
      setActive((i) => Math.min(i + 1, steps.length - 1));
    }, 1200);
    return () => clearInterval(id);
  }, [steps.length, image]);

  // Still waiting after 8 s means the free server was asleep: say so instead of looking frozen.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(id);
  }, []);

  return (
    <div
      aria-live="polite"
      className="rounded-[34px] border border-line bg-paper p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
    >
      <div className="mb-4 flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-ink">Checking now, this takes a few seconds</p>
        <span className="text-xs font-medium tabular-nums text-mute">
          Step {active + 1} of {steps.length}
        </span>
      </div>
      <ol className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {steps.map((label, i) => {
          const done = i < active;
          const current = i === active;
          return (
            <li
              key={label}
              aria-current={current ? "step" : undefined}
              className={`flex min-h-11 items-center gap-3 px-3.5 py-2 text-sm transition ${
                current
                  ? "brut brut-yellow font-bold"
                  : done
                    ? "brut-well font-semibold text-ink"
                    : "brut-well text-mute"
              }`}
            >
              <span
                aria-hidden="true"
                className={`brut-tag !size-6 shrink-0 justify-center !px-0 !py-0 text-xs tabular-nums ${
                  done ? "brut-lime" : current ? "brut-white" : "brut-white opacity-60"
                }`}
              >
                {done ? "✓" : i + 1}
              </span>
              <span>
                {label}
                {done && <span className="sr-only"> (done)</span>}
                {current && <span className="sr-only"> (in progress)</span>}
              </span>
            </li>
          );
        })}
      </ol>
      {slow && (
        <p className="mt-3 text-sm text-mute">
          The free server was asleep and is waking up. The first check can take up to 40 seconds; the next ones are quick.
        </p>
      )}
    </div>
  );
}
