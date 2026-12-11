import type { Flag } from "./api";

export type Segment =
  | { kind: "plain"; text: string }
  | { kind: "flag"; text: string; flag: Flag; index: number };

/**
 * Split `text` into plain and flagged segments.
 * Flags that are non-integer, reversed, empty, out of range, or overlapping
 * an earlier flag are skipped so malformed spans never break rendering.
 */
export function segments(text: string, flags: Flag[]): Segment[] {
  const sorted = flags
    .filter(
      (f) =>
        Number.isInteger(f.start) &&
        Number.isInteger(f.end) &&
        f.start >= 0 &&
        f.end > f.start &&
        f.end <= text.length,
    )
    .sort((a, b) => a.start - b.start || b.end - a.end);

  const out: Segment[] = [];
  let cursor = 0;
  let index = 0;

  for (const flag of sorted) {
    if (flag.start < cursor) continue; // overlaps a flag already placed
    if (flag.start > cursor) {
      out.push({ kind: "plain", text: text.slice(cursor, flag.start) });
    }
    out.push({ kind: "flag", text: text.slice(flag.start, flag.end), flag, index });
    index += 1;
    cursor = flag.end;
  }

  if (cursor < text.length) {
    out.push({ kind: "plain", text: text.slice(cursor) });
  }
  return out;
}
