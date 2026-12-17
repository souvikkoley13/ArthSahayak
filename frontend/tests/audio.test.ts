import { describe, expect, it } from "vitest";
import { SILENCE_PEAK, TARGET_RATE, bytesToBase64, encodeWav, peakOf } from "@/lib/audio";

const ascii = (buf: ArrayBuffer, at: number, n: number) => String.fromCharCode(...new Uint8Array(buf, at, n));

describe("encodeWav", () => {
  it("writes a valid 16 kHz mono 16-bit PCM header", () => {
    const wav = encodeWav(new Float32Array(16_000)); // one second
    const v = new DataView(wav);
    expect(wav.byteLength).toBe(44 + 32_000);
    expect([ascii(wav, 0, 4), ascii(wav, 8, 4), ascii(wav, 12, 4), ascii(wav, 36, 4)]).toEqual(["RIFF", "WAVE", "fmt ", "data"]);
    expect(v.getUint32(4, true)).toBe(36 + 32_000); // RIFF size
    expect(v.getUint16(20, true)).toBe(1); // PCM
    expect(v.getUint16(22, true)).toBe(1); // mono
    expect(v.getUint32(24, true)).toBe(TARGET_RATE);
    expect(v.getUint32(28, true)).toBe(TARGET_RATE * 2); // byte rate
    expect(v.getUint16(34, true)).toBe(16);
    expect(v.getUint32(40, true)).toBe(32_000); // data size
  });

  it("converts samples to signed 16-bit and clamps anything outside [-1, 1]", () => {
    const v = new DataView(encodeWav(new Float32Array([0, 1, -1, 0.5, -0.5, 2.5, -3])));
    const at = (i: number) => v.getInt16(44 + i * 2, true);
    expect([at(0), at(1), at(2)]).toEqual([0, 32767, -32768]);
    expect(at(3)).toBe(16384);
    expect(at(4)).toBe(-16384);
    expect([at(5), at(6)]).toEqual([32767, -32768]); // clipped, not wrapped
  });

  it("an empty clip is still a valid file with no data", () => {
    const wav = encodeWav(new Float32Array(0));
    expect(wav.byteLength).toBe(44);
    expect(new DataView(wav).getUint32(40, true)).toBe(0);
  });

  it("uses the sample rate it is given", () => {
    expect(new DataView(encodeWav(new Float32Array(10), 8000)).getUint32(24, true)).toBe(8000);
  });
});

describe("bytesToBase64", () => {
  it("round-trips, including a clip big enough to need several chunks", () => {
    const bytes = new Uint8Array(100_000).map((_, i) => (i * 31) % 256);
    const back = Uint8Array.from(atob(bytesToBase64(bytes)), (c) => c.charCodeAt(0));
    expect(back.length).toBe(bytes.length);
    expect(back.every((b, i) => b === bytes[i])).toBe(true);
  });

  it("is what the API expects for a WAV: it starts with the base64 of RIFF", () => {
    expect(bytesToBase64(new Uint8Array(encodeWav(new Float32Array(100)))).startsWith("UklGR")).toBe(true);
  });
});

import { describeMicError, loudness } from "@/lib/audio";

describe("describeMicError", () => {
  it("tells the student what to do for each way the microphone can fail", () => {
    expect(describeMicError("NotAllowedError", true)).toContain("blocked for this site");
    expect(describeMicError("NotAllowedError", true)).toContain("set Microphone to Allow");
    expect(describeMicError("PermissionDeniedError", true)).toContain("blocked");
    expect(describeMicError("NotFoundError", true)).toContain("No microphone was found");
    expect(describeMicError("NotReadableError", true)).toContain("busy");
    expect(describeMicError("SecurityError", true)).toContain("https");
  });

  it("an insecure page (http on an IP address) gets the https explanation whatever the error was", () => {
    expect(describeMicError("NotAllowedError", false)).toContain("https://, or localhost");
    expect(describeMicError(undefined, false)).toContain("secure page");
  });

  it("an unknown error still says something useful and names the error", () => {
    expect(describeMicError("WeirdError", true)).toContain("(WeirdError)");
    expect(describeMicError(undefined, true)).not.toContain("undefined");
  });
});

describe("loudness", () => {
  it("is 0 for silence and for no samples, and rises with volume", () => {
    expect(loudness(new Float32Array(512))).toBe(0);
    expect(loudness(new Float32Array(0))).toBe(0);
    const quiet = loudness(new Float32Array(512).fill(0.02));
    const speech = loudness(new Float32Array(512).fill(0.1));
    expect(quiet).toBeGreaterThan(0.05);
    expect(speech).toBeGreaterThan(quiet);
    expect(speech).toBeLessThan(1);
  });

  it("never goes above 1, even for a clipped signal", () => {
    expect(loudness(new Float32Array(512).fill(1))).toBe(1);
  });

  it("a full-scale sine reads as loud, a faint hiss as below the 'no sound' threshold", () => {
    const sine = Float32Array.from({ length: 512 }, (_, i) => Math.sin(i / 5));
    expect(loudness(sine)).toBeGreaterThan(0.9);
    expect(loudness(new Float32Array(512).fill(0.001))).toBeLessThan(0.02);
  });
});

describe("peakOf and the silence limit", () => {
  it("peakOf is the loudest sample, positive or negative", () => {
    expect(peakOf(new Float32Array([0, 0.2, -0.7, 0.4]))).toBeCloseTo(0.7);
    expect(peakOf(new Float32Array(0))).toBe(0);
  });

  it("digital silence and faint hiss are below the limit, ordinary quiet speech is above it", () => {
    expect(peakOf(new Float32Array(1000))).toBeLessThan(SILENCE_PEAK);
    expect(peakOf(new Float32Array(1000).fill(0.003))).toBeLessThan(SILENCE_PEAK);
    expect(peakOf(new Float32Array(1000).fill(0.05))).toBeGreaterThan(SILENCE_PEAK);
  });
});
