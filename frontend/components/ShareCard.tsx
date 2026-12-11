"use client";

import { useState } from "react";
import type { Band } from "@/lib/api";

const VERDICT: Record<Band, string> = {
  safe: "looks safe",
  caution: "needs caution",
  scam: "is likely a scam",
};

interface Props {
  score: number;
  band: Band;
}

export default function ShareCard({ score, band }: Props) {
  const [message, setMessage] = useState("");

  async function share() {
    // Never include the user's pasted message: only the verdict and a link.
    const url = `${window.location.origin}/check`;
    const text = `I checked a message with ArthSahayak: it ${VERDICT[band]} (risk score ${Math.round(score)}/100). Check yours before you pay anyone.`;

    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ title: "ArthSahayak result", text, url });
        setMessage("Shared.");
      } else {
        await navigator.clipboard.writeText(`${text} ${url}`);
        setMessage("Copied to clipboard.");
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return; // user closed the share sheet
      setMessage("Couldn't share. Please copy the link manually.");
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-line bg-paper p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] sm:px-5">
      <div>
        <p className="text-sm font-semibold text-ink">Warn a friend</p>
        <p className="text-xs text-mute">Shares only the score and link—never your message.</p>
      </div>
      <div className="flex items-center gap-3">
        <p role="status" className="text-xs font-medium text-mute">
          {message}
        </p>
        <button
          type="button"
          onClick={() => void share()}
          className="inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-soft px-5 text-sm font-semibold text-ink transition hover:bg-slate-100"
        >
          Share result
        </button>
      </div>
    </div>
  );
}
