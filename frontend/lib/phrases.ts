/* Live voice typing, the maths: cut a stream of microphone samples into spoken phrases at the pauses, so each phrase can
   go to Gemini while the student is still talking and the text appears in the box item by item.

   Everything here is a plain function or class over Float32Array samples, so it is unit tested without a microphone. */

import { TARGET_RATE } from "@/lib/audio";

/** Length of one analysis frame. */
export const FRAME_MS = 50;
/** A pause this long ends a phrase. Natural gaps between "chai 20" and "auto 60" are about this long or longer. */
export const PAUSE_MS = 600;
/** Audio kept from before the first loud frame, so the start of the first word is not clipped. */
export const PRE_ROLL_MS = 300;
/** Less than this much actual speech is a cough or a tap, not a phrase. */
export const MIN_SPEECH_MS = 300;
/** A phrase never grows past this: it is cut and sent so a long monologue still appears while talking. */
export const MAX_PHRASE_MS = 15_000;
/** Speech is louder than 3x the room's noise, and never quieter than this (root mean square). */
export const MIN_SPEECH_RMS = 0.01;
/** The first frames teach the detector the room's noise level (a fan, a busy hostel). */
const WARMUP_FRAMES = 6;
/** Never assume the room is noisier than this, so someone who starts talking at once is still heard. */
const FLOOR_CAP = 0.02;
/** During the warm-up only an obviously loud voice counts as speech. */
const WARMUP_SPEECH_RMS = 0.08;

export function rms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / samples.length);
}

function concat(chunks: Float32Array[]): Float32Array {
  const out = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/** Feed it microphone blocks of any size; it returns each phrase (samples at the input rate) as soon as the pause after it ends. */
export class PhraseSegmenter {
  private readonly frameSize: number;
  private pending: Float32Array = new Float32Array(0);
  private preRoll: Float32Array[] = [];
  private phrase: Float32Array[] = [];
  private speaking = false;
  private speechFrames = 0;
  private silentFrames = 0;
  private floor = 0.002; // running estimate of the room's noise level
  private warmFrames = 0;
  private warmSum = 0;
  /** Loudest frame seen so far, for the "we can't hear anything" hint. */
  peakRms = 0;
  /** Loudness of the latest frame, 0 to 1, for the level bar. */
  level = 0;

  constructor(private readonly sampleRate: number) {
    this.frameSize = Math.max(1, Math.round((sampleRate * FRAME_MS) / 1000));
  }

  private threshold(): number {
    return Math.max(MIN_SPEECH_RMS, this.floor * 3);
  }

  push(block: Float32Array): Float32Array[] {
    const out: Float32Array[] = [];
    this.pending = this.pending.length ? concat([this.pending, block]) : block;
    while (this.pending.length >= this.frameSize) {
      const frame = this.pending.slice(0, this.frameSize);
      this.pending = this.pending.slice(this.frameSize);
      const done = this.frame(frame);
      if (done) out.push(done);
    }
    return out;
  }

  private frame(f: Float32Array): Float32Array | null {
    const r = rms(f);
    this.peakRms = Math.max(this.peakRms, r);
    this.level = Math.min(1, r * 6);
    let loud: boolean;
    if (this.warmFrames < WARMUP_FRAMES) {
      this.warmFrames++;
      this.warmSum += r;
      this.floor = Math.min(FLOOR_CAP, this.warmSum / this.warmFrames);
      loud = r > WARMUP_SPEECH_RMS;
    } else {
      loud = r > this.threshold();
    }
    const preRollFrames = Math.ceil(PRE_ROLL_MS / FRAME_MS);

    if (!this.speaking) {
      if (!loud) this.floor = this.floor * 0.95 + r * 0.05; // only quiet frames teach us the room's noise
      this.preRoll.push(f);
      if (this.preRoll.length > preRollFrames) this.preRoll.shift();
      if (loud) {
        this.speaking = true;
        this.phrase = [...this.preRoll];
        this.preRoll = [];
        this.speechFrames = 1;
        this.silentFrames = 0;
      }
      return null;
    }

    this.phrase.push(f);
    if (loud) {
      this.speechFrames++;
      this.silentFrames = 0;
    } else {
      this.silentFrames++;
    }
    const tooLong = this.phrase.length * FRAME_MS >= MAX_PHRASE_MS;
    if (this.silentFrames * FRAME_MS >= PAUSE_MS || tooLong) return this.finish();
    return null;
  }

  private finish(): Float32Array | null {
    const enough = this.speechFrames * FRAME_MS >= MIN_SPEECH_MS;
    const samples = enough ? concat(this.phrase) : null;
    this.speaking = false;
    this.phrase = [];
    this.speechFrames = 0;
    this.silentFrames = 0;
    return samples;
  }

  /** The student tapped Stop: whatever they were saying is the last phrase. */
  flush(): Float32Array | null {
    if (!this.speaking) return null;
    return this.finish();
  }
}

/** Resample mono samples to 16 kHz (the rate the API expects) by averaging input samples inside each output sample. */
export function resampleTo16k(samples: Float32Array, fromRate: number): Float32Array {
  if (fromRate === TARGET_RATE) return samples;
  const ratio = fromRate / TARGET_RATE;
  const outLength = Math.max(1, Math.floor(samples.length / ratio));
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const start = i * ratio;
    const end = Math.min(samples.length, (i + 1) * ratio);
    const a = Math.floor(start);
    const b = Math.max(a + 1, Math.ceil(end));
    let sum = 0;
    for (let j = a; j < b && j < samples.length; j++) sum += samples[j];
    out[i] = sum / Math.max(1, Math.min(b, samples.length) - a);
  }
  return out;
}

const hasDigit = (s: string) => /\d/.test(s);
/** A phrase that is only a currency word ("rupees") belongs to the amount before it, not to a new item. */
const CURRENCY_ONLY = /^(?:rupees?|rupaye|rupay|rs\.?|only)$/i;

/** Tidy one phrase from the transcriber: no trailing commas or full stops, no stray quotes. */
export function tidyPhrase(text: string): string {
  return text.replace(/\s+/g, " ").trim().replace(/^["']+|["']+$/g, "").replace(/[,.;\s]+$/g, "").trim();
}

/** Join phrases in the order spoken. An item without its amount yet ("kal recharge") continues into the next phrase with a
    space; once a phrase has an amount, the next one starts a new item after a comma. Empty phrases (not yet read) are skipped. */
export function joinPhrases(phrases: (string | null | undefined)[]): string {
  let out = "";
  for (const raw of phrases) {
    const p = tidyPhrase(raw ?? "");
    if (!p) continue;
    if (!out) out = p;
    else if (CURRENCY_ONLY.test(p)) out += ` ${p}`;
    else out += hasDigit(out.slice(out.lastIndexOf(",") + 1)) ? `, ${p}` : ` ${p}`;
  }
  return out;
}

/** Run at most `max` async jobs at once, the rest wait their turn in order (keeps a burst of phrases from tripping Gemini's free-tier limit). */
export function createLimiter(max: number) {
  let active = 0;
  const waiting: (() => void)[] = [];
  const next = () => {
    active--;
    waiting.shift()?.();
  };
  return async function run<T>(job: () => Promise<T>): Promise<T> {
    if (active >= max) await new Promise<void>((resolve) => waiting.push(resolve));
    active++;
    try {
      return await job();
    } finally {
      next();
    }
  };
}
