import type { Flag } from "@/lib/api";

const TITLES: Record<string, string> = {
  upfront_fee: "Asks for money upfront",
  unrealistic_pay: "Pay that sounds too good to be true",
  off_platform_contact: "Pushes you to chat off-platform",
  urgency: "Pressure to act fast",
  upi_collect: "Suspicious UPI payment request",
  short_link: "Shortened link hides the real site",
  suspicious_link: "Suspicious link",
  no_interview: "No interview or screening",
  task_scam: "Looks like a paid-task scam",
  impersonation: "May be pretending to be someone else",
  personal_data: "Asks for personal or bank details",
};

function titleFor(type: string): string {
  if (TITLES[type]) return TITLES[type];
  const words = type.replace(/_/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Warning sign";
}

interface Props {
  text: string;
  flags: Flag[];
  /** Show only the first `limit` flags (numbering is kept); the caller offers a "more" control for the rest. */
  limit?: number;
}

export default function FlagList({ text, flags, limit }: Props) {
  if (flags.length === 0) {
    return <p className="text-sm text-mute">No specific warning signs were found in this message.</p>;
  }

  return (
    <ol className="space-y-3">
      {(limit === undefined ? flags : flags.slice(0, limit)).map((f, i) => {
        const valid =
          Number.isInteger(f.start) && Number.isInteger(f.end) && f.start >= 0 && f.end > f.start && f.end <= text.length;
        const quoted = valid ? text.slice(f.start, f.end) : "";
        return (
          <li key={`${f.type}-${f.start}-${i}`} className="brut-well p-3.5">
            <div className="flex items-center gap-2.5">
              <span
                className="brut-tag brut-red !size-7 shrink-0 justify-center !px-0 !py-0 text-sm tabular-nums"
              >
                {i + 1}
              </span>
              <p className="text-sm font-semibold text-ink">{titleFor(f.type)}</p>
            </div>
            {quoted && (
              <blockquote className="mt-2.5 inline-block max-w-full break-words rounded-[4px] border-[1.5px] border-[#12150f] bg-[#ffd93d] px-2 py-0.5 text-sm font-medium text-[#12150f]">
                &ldquo;{quoted}&rdquo;
              </blockquote>
            )}
            <p className="mt-2.5 text-sm leading-relaxed text-ink">{f.reason}</p>
          </li>
        );
      })}
    </ol>
  );
}
