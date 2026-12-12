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
}

export default function FlagList({ text, flags }: Props) {
  if (flags.length === 0) {
    return <p className="text-sm text-mute">No specific warning signs were found in this message.</p>;
  }

  return (
    <ol className="space-y-3">
      {flags.map((f, i) => {
        const valid =
          Number.isInteger(f.start) && Number.isInteger(f.end) && f.start >= 0 && f.end > f.start && f.end <= text.length;
        const quoted = valid ? text.slice(f.start, f.end) : "";
        return (
          <li key={`${f.type}-${f.start}-${i}`} className="rounded-[24px] border border-line bg-soft p-3.5">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-semibold tabular-nums text-white">
                {i + 1}
              </span>
              <p className="text-sm font-semibold text-ink">{titleFor(f.type)}</p>
            </div>
            {quoted && (
              <blockquote className="mt-2 break-words border-l-2 border-scam pl-3 text-sm italic text-mute">
                &ldquo;{quoted}&rdquo;
              </blockquote>
            )}
            <p className="mt-2 text-sm leading-relaxed text-ink">{f.reason}</p>
          </li>
        );
      })}
    </ol>
  );
}
