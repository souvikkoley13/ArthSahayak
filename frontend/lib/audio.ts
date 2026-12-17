/* Voice typing, the browser half: microphone samples become 16 kHz mono 16-bit WAV, which is what POST /transcribe sends
   to Gemini. The browser captures raw samples (no WebM or MP4 container to decode) and the server only ever sees WAV.
   One spoken phrase is a few seconds, about 30 to 130 KB. */

export const TARGET_RATE = 16_000;
export const MAX_RECORD_S = 60;
/** Shorter than this is a tap, not speech. */
export const MIN_RECORD_S = 0.5;

/** Below this peak (about -40 dBFS) a clip holds no speech: it is silence or faint hiss and is never sent. */
export const SILENCE_PEAK = 0.01;

/** The loudest sample in the block, 0 to 1. */
export function peakOf(samples: Float32Array): number {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = Math.abs(samples[i]);
    if (v > peak) peak = v;
  }
  return peak;
}

/** Mono float samples in [-1, 1] -> a complete WAV file (44-byte header + 16-bit PCM). */
export function encodeWav(samples: Float32Array, sampleRate: number = TARGET_RATE): ArrayBuffer {
  const dataBytes = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  const text = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  text(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true); // PCM header size
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  text(36, "data");
  view.setUint32(40, dataBytes, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff), true);
  }
  return buffer;
}

/** Raw bytes -> base64, in chunks so a long clip does not overflow the call stack. */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

/** A plain-language reason (and what to do) for a failed microphone request. `name` is the DOMException name. */
export function describeMicError(name: string | undefined, secureContext: boolean): string {
  if (!secureContext) {
    return "The microphone only works on a secure page: https://, or localhost. Open the live site (not an IP address) and try again.";
  }
  switch (name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
      return "The microphone is blocked for this site. Click the lock or settings icon next to the address, set Microphone to Allow, reload the page and tap Speak again.";
    case "NotFoundError":
    case "OverconstrainedError":
    case "DevicesNotFoundError":
      return "No microphone was found. Plug one in, or pick an input in your system sound settings, then try again.";
    case "NotReadableError":
    case "TrackStartError":
    case "AbortError":
      return "The microphone is busy or can't start (another app may be using it). Close that app and try again.";
    case "SecurityError":
      return "The browser refused microphone access on this page. Open the live site over https and try again.";
    default:
      return `The microphone couldn't start${name ? ` (${name})` : ""}. Check it is plugged in and allowed, or type what you spent instead.`;
  }
}

/** Loudness of a block of samples, 0 to 1 (root mean square, boosted so ordinary speech reaches about half the bar). */
export function loudness(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.min(1, Math.sqrt(sum / samples.length) * 6);
}
