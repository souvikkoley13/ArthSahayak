import { describe, expect, it } from "vitest";
import {
  FRAME_MS, MAX_PHRASE_MS, MIN_SPEECH_MS, PAUSE_MS, PRE_ROLL_MS, PhraseSegmenter, createLimiter, joinPhrases, resampleTo16k, rms, tidyPhrase,
} from "@/lib/phrases";
import { previewText } from "@/lib/speechPreview";

const RATE = 16_000;
const seconds = (n: number) => Math.round(n * RATE);

/** A 220 Hz tone: stands in for speech (loud, rms about 0.21). */
const tone = (s: number, amp = 0.3) => Float32Array.from({ length: seconds(s) }, (_, i) => amp * Math.sin((2 * Math.PI * 220 * i) / RATE));
/** Quiet room hiss. */
const hiss = (s: number, amp = 0.001) => Float32Array.from({ length: seconds(s) }, (_, i) => amp * Math.sin(i * 1.7));
const join = (...parts: Float32Array[]) => {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};
/** Feed a signal in blocks the size a browser really delivers. */
function run(seg: PhraseSegmenter, signal: Float32Array, block = 2048): Float32Array[] {
  const out: Float32Array[] = [];
  for (let i = 0; i < signal.length; i += block) out.push(...seg.push(signal.slice(i, i + block)));
  return out;
}
const dur = (a: Float32Array) => a.length / RATE;

describe("PhraseSegmenter: phrases at the pauses", () => {
  it("cuts two spoken phrases separated by a pause, and returns the first as soon as its pause is over", () => {
    const seg = new PhraseSegmenter(RATE);
    // quiet, "chai 20" (1 s), a 1 s pause, "auto 60" (1 s), a 1 s pause
    const phrases = run(seg, join(hiss(0.5), tone(1), hiss(1), tone(1), hiss(1)));
    expect(phrases).toHaveLength(2);
    // each phrase is the speech plus the lead-in and the pause that proved it was over (but never the whole pause)
    for (const p of phrases) {
      expect(dur(p)).toBeGreaterThan(1);
      expect(dur(p)).toBeLessThan(1 + PRE_ROLL_MS / 1000 + PAUSE_MS / 1000 + 0.2);
    }
  });

  it("returns a phrase only after the full pause, not at the first quiet moment", () => {
    const seg = new PhraseSegmenter(RATE);
    expect(run(seg, join(hiss(0.3), tone(1), hiss((PAUSE_MS - 150) / 1000)))).toHaveLength(0); // pause not long enough yet
    expect(run(seg, hiss(0.3))).toHaveLength(1); // now it is
  });

  it("a short breath inside a phrase does not split it", () => {
    const seg = new PhraseSegmenter(RATE);
    const phrases = run(seg, join(hiss(0.3), tone(0.8), hiss(0.3), tone(0.8), hiss(1)));
    expect(phrases).toHaveLength(1);
    expect(dur(phrases[0])).toBeGreaterThan(1.9);
  });

  it("ignores a blip shorter than a word (a cough, a tap) and pure silence", () => {
    const seg = new PhraseSegmenter(RATE);
    expect(run(seg, join(hiss(1), tone((MIN_SPEECH_MS - 150) / 1000), hiss(1.2)))).toHaveLength(0);
    expect(run(new PhraseSegmenter(RATE), hiss(3))).toHaveLength(0);
    expect(run(new PhraseSegmenter(RATE), new Float32Array(seconds(3)))).toHaveLength(0);
  });

  it("flush() returns what was being said when the student taps Stop, once", () => {
    const seg = new PhraseSegmenter(RATE);
    expect(run(seg, join(hiss(0.3), tone(1.2)))).toHaveLength(0); // still talking
    const last = seg.flush();
    expect(last).not.toBeNull();
    expect(dur(last as Float32Array)).toBeGreaterThan(1.2);
    expect(seg.flush()).toBeNull();
  });

  it("flush() with nothing being said, or only a blip, returns nothing", () => {
    expect(new PhraseSegmenter(RATE).flush()).toBeNull();
    const seg = new PhraseSegmenter(RATE);
    run(seg, join(hiss(0.5), tone(0.1)));
    expect(seg.flush()).toBeNull();
  });

  it("keeps a little audio from before the first loud frame so the first word is not clipped", () => {
    const seg = new PhraseSegmenter(RATE);
    const [p] = run(seg, join(hiss(1), tone(1), hiss(1)));
    expect(dur(p)).toBeGreaterThan(1 + PRE_ROLL_MS / 1000 - 0.1);
  });

  it("cuts a monologue that never pauses at the maximum length, so it still appears while talking", () => {
    const seg = new PhraseSegmenter(RATE);
    const phrases = run(seg, join(hiss(0.2), tone(MAX_PHRASE_MS / 1000 + 2)));
    expect(phrases.length).toBeGreaterThanOrEqual(1);
    expect(dur(phrases[0])).toBeLessThanOrEqual(MAX_PHRASE_MS / 1000 + 0.2);
  });

  it("someone who starts talking at once (no quiet lead-in) is still heard", () => {
    const phrases = run(new PhraseSegmenter(RATE), join(tone(1), hiss(1)));
    expect(phrases).toHaveLength(1);
    expect(dur(phrases[0])).toBeGreaterThan(1);
  });

  it("adapts to a noisy room: steady background noise is not speech, a voice over it is", () => {
    const seg = new PhraseSegmenter(RATE);
    const noise = (s: number) => hiss(s, 0.02); // quite loud room
    expect(run(seg, noise(3))).toHaveLength(0);
    expect(run(seg, join(tone(1, 0.4), noise(1.2)))).toHaveLength(1);
  });

  it("works at the sample rates browsers really use (44.1 and 48 kHz) and with odd block sizes", () => {
    for (const rate of [44_100, 48_000]) {
      const seg = new PhraseSegmenter(rate);
      const at = (n: number) => Math.round(n * rate);
      const t = Float32Array.from({ length: at(1) }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 220 * i) / rate));
      const q = new Float32Array(at(1.2));
      const signal = join(q.slice(0, at(0.3)), t, q);
      const out: Float32Array[] = [];
      for (let i = 0; i < signal.length; i += 777) out.push(...seg.push(signal.slice(i, i + 777)));
      expect(out).toHaveLength(1);
    }
  });

  it("reports the loudness for the level bar and the loudest frame for the 'no sound' hint", () => {
    const seg = new PhraseSegmenter(RATE);
    run(seg, hiss(0.5));
    expect(seg.peakRms).toBeLessThan(0.004);
    run(seg, tone(0.5));
    expect(seg.level).toBeGreaterThan(0.5);
    expect(seg.peakRms).toBeGreaterThan(0.1);
  });

  it("uses 50 ms frames and a 0.6 s pause", () => {
    expect(FRAME_MS).toBe(50);
    expect(PAUSE_MS).toBe(600);
  });
});

describe("rms", () => {
  it("is 0 for nothing and the amplitude over root two for a sine", () => {
    expect(rms(new Float32Array(0))).toBe(0);
    expect(rms(tone(1, 1))).toBeCloseTo(Math.SQRT1_2, 2);
  });
});

describe("resampleTo16k", () => {
  it("keeps the same samples at 16 kHz and divides the length by the ratio otherwise", () => {
    const a = tone(1);
    expect(resampleTo16k(a, 16_000)).toBe(a);
    expect(resampleTo16k(new Float32Array(48_000), 48_000)).toHaveLength(16_000);
    expect(resampleTo16k(new Float32Array(44_100), 44_100)).toHaveLength(16_000);
  });

  it("keeps a speech-band tone's frequency and loudness", () => {
    const rate = 48_000;
    const src = Float32Array.from({ length: rate }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 440 * i) / rate));
    const out = resampleTo16k(src, rate);
    let crossings = 0;
    for (let i = 1; i < out.length; i++) if (out[i - 1] < 0 && out[i] >= 0) crossings++;
    expect(crossings).toBeGreaterThan(436);
    expect(crossings).toBeLessThan(444); // 440 cycles in one second
    expect(rms(out)).toBeGreaterThan(0.33); // about 0.5 / sqrt 2, a little lost to the averaging
  });

  it("an empty or tiny block still gives a valid result", () => {
    expect(resampleTo16k(new Float32Array(0), 48_000).length).toBeGreaterThanOrEqual(1);
    expect(resampleTo16k(new Float32Array([0.5, 0.5, 0.5]), 48_000)).toHaveLength(1);
  });
});

describe("joinPhrases: the order spoken", () => {
  it("puts a comma between finished items and skips phrases not read yet", () => {
    expect(joinPhrases(["chai 20", "auto 60", "kal recharge 299"])).toBe("chai 20, auto 60, kal recharge 299");
    expect(joinPhrases(["chai 20", null, "", "auto 60"])).toBe("chai 20, auto 60");
    expect(joinPhrases([])).toBe("");
  });

  it("an item that has no amount yet continues into the next phrase (a split in the middle of 'kal recharge ... 299')", () => {
    expect(joinPhrases(["chai 20", "kal recharge", "299"])).toBe("chai 20, kal recharge 299");
    expect(joinPhrases(["kal", "recharge", "do sau 99"])).toBe("kal recharge do sau 99");
  });

  it("a phrase that is only 'rupees' stays with the amount before it", () => {
    expect(joinPhrases(["chai 20", "rupees", "auto 60"])).toBe("chai 20 rupees, auto 60");
    expect(joinPhrases(["do sau 99", "Rs."])).toBe("do sau 99 Rs");
  });

  it("keeps what was already typed in the box first", () => {
    expect(joinPhrases(["chai 20", "auto 60"])).toBe("chai 20, auto 60");
    expect(joinPhrases(["movie 250", "popcorn 180"])).toBe("movie 250, popcorn 180");
  });

  it("tidies each phrase: trailing commas and full stops, quotes, doubled spaces", () => {
    expect(tidyPhrase('  "chai   20,"  ')).toBe("chai 20");
    expect(tidyPhrase("auto 60.")).toBe("auto 60");
    expect(joinPhrases(["chai 20,", "auto 60."])).toBe("chai 20, auto 60");
  });
});

describe("createLimiter", () => {
  it("never runs more than the limit at once, and keeps the jobs' order and results", async () => {
    const limit = createLimiter(2);
    let active = 0;
    let maxActive = 0;
    const job = (n: number) => async () => {
      active++;
      maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 15));
      active--;
      return n;
    };
    const results = await Promise.all([1, 2, 3, 4, 5].map((n) => limit(job(n))));
    expect(results).toEqual([1, 2, 3, 4, 5]);
    expect(maxActive).toBe(2);
  });

  it("a failing job does not block the ones behind it", async () => {
    const limit = createLimiter(1);
    const results = await Promise.allSettled([limit(async () => { throw new Error("boom"); }), limit(async () => "ok")]);
    expect(results.map((r) => r.status)).toEqual(["rejected", "fulfilled"]);
  });
});

describe("previewText (the browser recognizer's running text)", () => {
  const result = (t: string) => [{ transcript: t }];
  it("joins every result so far, finished and still changing", () => {
    expect(previewText({ results: [result("chai bees"), result("auto sixty")] })).toBe("chai bees auto sixty");
    expect(previewText({ results: [] })).toBe("");
    expect(previewText({ results: [result("  chai   20 ")] })).toBe("chai 20");
  });
});
