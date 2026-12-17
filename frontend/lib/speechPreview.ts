/* An instant, rough "Hearing: ..." line while the student talks, from the browser's own speech recognition.

   It is only a preview: the accurate text comes from Gemini phrase by phrase. It exists because the browser's recognizer
   streams words as you say them, with no network round trip to our server. It is off where it would not help or could hurt:
   - Firefox has no speech recognition at all;
   - on phones (touch devices) running it next to our own microphone capture can make one of them go silent, so phones
     use Gemini only;
   - it never changes what is saved: every failure here is swallowed and recording carries on. */

type Alt = { transcript: string };
type Result = ArrayLike<Alt>;
export type PreviewEvent = { results: ArrayLike<Result> };

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: PreviewEvent) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
}

type RecognitionCtor = new () => Recognition;

function ctor(): RecognitionCtor | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

/** Touch-first devices: skip the preview (see the note at the top of this file). */
export function isTouchDevice(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(pointer: coarse)").matches === true || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

export function previewSupported(): boolean {
  return ctor() !== undefined && !isTouchDevice();
}

/** All the words heard so far in this recognition session, finished and still-changing, as one string. */
export function previewText(event: PreviewEvent): string {
  return Array.from(event.results)
    .map((r) => r[0]?.transcript ?? "")
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

const FATAL = new Set(["not-allowed", "service-not-allowed", "audio-capture", "language-not-supported"]);

/** Start the preview; `onText` gets the running text. Returns a function that stops it. Never throws. */
export function startPreview(onText: (text: string) => void, lang = "en-IN"): () => void {
  const Ctor = ctor();
  if (!Ctor || isTouchDevice()) return () => {};
  let active = true;
  let base = ""; // words from earlier sessions: Chrome ends a session after a quiet moment and we start another
  let rec: Recognition;
  try {
    rec = new Ctor();
  } catch {
    return () => {};
  }
  rec.lang = lang;
  rec.continuous = true;
  rec.interimResults = true;
  let last = ""; // the running text of the current session
  rec.onresult = (e) => {
    last = previewText(e);
    onText(`${base} ${last}`.trim());
  };
  rec.onerror = (e) => {
    if (e.error && FATAL.has(e.error)) active = false; // blocked or unsupported: carry on without the preview
  };
  rec.onend = () => {
    if (!active) return;
    base = `${base} ${last}`.trim();
    last = "";
    try {
      rec.start();
    } catch {
      active = false;
    }
  };
  try {
    rec.start();
  } catch {
    return () => {};
  }
  return () => {
    active = false;
    rec.onresult = null;
    rec.onend = null;
    rec.onerror = null;
    try {
      rec.stop();
    } catch {
      /* already stopped */
    }
  };
}
