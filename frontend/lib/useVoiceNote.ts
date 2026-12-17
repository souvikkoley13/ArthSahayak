"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_RECORD_S, MIN_RECORD_S, SILENCE_PEAK, bytesToBase64, describeMicError, encodeWav, peakOf } from "@/lib/audio";
import { PhraseSegmenter, resampleTo16k } from "@/lib/phrases";
import { previewSupported, startPreview } from "@/lib/speechPreview";

export type VoiceState = "idle" | "recording" | "finishing";

export interface VoiceHandlers {
  /** One spoken phrase as 16 kHz WAV (base64), sent the moment the pause after it is heard. Return a promise to be waited for. */
  onPhrase: (wavBase64: string, index: number) => void | Promise<void>;
  /** Called once after Stop, when the last phrase has been handled. Not called when the recording was cancelled or failed. */
  onFinish: (info: { phrases: number }) => void;
  onError: (message: string) => void;
  /** The rough instant text from the browser's own recognizer (desktop Chrome, Edge, Safari), when there is any. */
  onPreview?: (text: string) => void;
}

/* Live voice typing without choosing a language. The microphone is read as raw samples; the pauses between phrases are
   found on the phone itself, and each phrase goes to `onPhrase` as soon as it ends, so the caller can transcribe it while
   the student is still talking. A pause of 0.6 s ends a phrase. Works in every browser that can open a microphone
   (Chrome, Edge, Firefox, Safari), on phones too. The microphone is released when recording stops, on unmount, and when
   the clip reaches MAX_RECORD_S. */
export function useVoiceNote(handlers: VoiceHandlers) {
  const [state, setState] = useState<VoiceState>("idle");
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const [silent, setSilent] = useState(false);
  const stream = useRef<MediaStream | null>(null);
  const ctx = useRef<AudioContext | null>(null);
  const cleanups = useRef<(() => void)[]>([]);
  const segmenter = useRef<PhraseSegmenter | null>(null);
  const everything = useRef<Float32Array[]>([]); // the whole recording, for the fallback when no pause was ever found
  const pending = useRef<Promise<void>[]>([]);
  const phraseCount = useRef(0);
  const startedAt = useRef(0);
  const peak = useRef(0);
  const timer = useRef(0);
  const live = useRef(false);
  const cancelled = useRef(false);
  const stopPreview = useRef<() => void>(() => {});
  const h = useRef(handlers);

  useEffect(() => {
    h.current = handlers;
  }, [handlers]);

  const release = useCallback(() => {
    live.current = false;
    window.clearInterval(timer.current);
    stopPreview.current();
    stopPreview.current = () => {};
    cleanups.current.forEach((fn) => fn());
    cleanups.current = [];
    void ctx.current?.close();
    ctx.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setLevel(0);
    setSilent(false);
  }, []);

  useEffect(
    () => () => {
      cancelled.current = true;
      release();
    },
    [release],
  );

  const send = useCallback((samples: Float32Array, rate: number) => {
    const at16k = resampleTo16k(samples, rate);
    if (peakOf(at16k) < SILENCE_PEAK) return; // a model asked to transcribe silence invents a line: never send it
    const index = phraseCount.current++;
    const wav = bytesToBase64(new Uint8Array(encodeWav(at16k)));
    pending.current.push(
      Promise.resolve(h.current.onPhrase(wav, index)).catch((e) => {
        h.current.onError(e instanceof Error ? e.message : "We couldn't read part of what you said. Try again or type it.");
      }),
    );
  }, []);

  const finish = useCallback(async () => {
    const rate = ctx.current?.sampleRate ?? 48_000;
    const last = segmenter.current?.flush();
    if (last) send(last, rate);
    // No pause was ever found (one long phrase, or a very quiet voice): send the whole recording as a single clip.
    if (phraseCount.current === 0 && everything.current.length > 0) {
      const total = everything.current.reduce((n, c) => n + c.length, 0);
      const all = new Float32Array(total);
      let at = 0;
      for (const c of everything.current) {
        all.set(c, at);
        at += c.length;
      }
      if ((Date.now() - startedAt.current) / 1000 >= MIN_RECORD_S) send(all, rate);
    }
    release();
    if (phraseCount.current === 0) {
      setState("idle");
      h.current.onError(
        peak.current < 0.01
          ? "We didn't hear any sound. Check that your microphone isn't muted and is the selected input, then try again."
          : "That was too short to catch. Tap the mic, say what you spent, then tap again.",
      );
      return;
    }
    setState("finishing");
    await Promise.all(pending.current);
    setState("idle");
    if (!cancelled.current) h.current.onFinish({ phrases: phraseCount.current });
  }, [release, send]);

  const stop = useCallback(() => {
    if (!live.current) return;
    live.current = false;
    void finish();
  }, [finish]);

  const cancel = useCallback(() => {
    cancelled.current = true;
    live.current = false;
    release();
    setState("idle");
  }, [release]);

  const start = useCallback(async () => {
    if (state !== "idle") return;
    if (!window.isSecureContext) {
      h.current.onError(describeMicError(undefined, false));
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      h.current.onError("This browser can't open the microphone here. Update it, or type what you spent instead.");
      return;
    }
    let media: MediaStream;
    try {
      media = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      console.warn("Microphone request failed", e);
      h.current.onError(describeMicError((e as DOMException)?.name, true));
      return;
    }
    const AudioCtx: typeof AudioContext | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      media.getTracks().forEach((t) => t.stop());
      h.current.onError("This browser can't process audio here. Type what you spent instead.");
      return;
    }
    const audio = new AudioCtx();
    try {
      await audio.resume();
      const source = audio.createMediaStreamSource(media);
      const seg = new PhraseSegmenter(audio.sampleRate);
      const onBlock = (block: Float32Array) => {
        if (!live.current) return;
        everything.current.push(block);
        for (const phrase of seg.push(block)) send(phrase, audio.sampleRate);
        peak.current = Math.max(peak.current, seg.peakRms);
        setLevel(seg.level);
        setSilent((Date.now() - startedAt.current) / 1000 > 2.5 && seg.peakRms < 0.004);
      };
      const mute = audio.createGain(); // a capture node must be pulled by the graph; muted, it makes no sound
      mute.gain.value = 0;
      mute.connect(audio.destination);
      if (audio.audioWorklet && typeof AudioWorkletNode !== "undefined") {
        const code = `class Capture extends AudioWorkletProcessor {
          constructor(){ super(); this.buf = new Float32Array(2048); this.n = 0; }
          process(inputs){ const ch = inputs[0] && inputs[0][0]; if (ch) { for (let i = 0; i < ch.length; i++) { this.buf[this.n++] = ch[i]; if (this.n === 2048) { this.port.postMessage(this.buf.slice(0)); this.n = 0; } } } return true; }
        } registerProcessor('arth-capture', Capture);`;
        const url = URL.createObjectURL(new Blob([code], { type: "application/javascript" }));
        await audio.audioWorklet.addModule(url);
        URL.revokeObjectURL(url);
        const node = new AudioWorkletNode(audio, "arth-capture");
        node.port.onmessage = (e: MessageEvent<Float32Array>) => onBlock(e.data);
        source.connect(node);
        node.connect(mute);
        cleanups.current.push(() => {
          node.port.onmessage = null;
          node.disconnect();
        });
      } else {
        const node = audio.createScriptProcessor(4096, 1, 1); // older browsers
        node.onaudioprocess = (e) => onBlock(new Float32Array(e.inputBuffer.getChannelData(0)));
        source.connect(node);
        node.connect(mute);
        cleanups.current.push(() => {
          node.onaudioprocess = null;
          node.disconnect();
        });
      }
      cleanups.current.push(() => source.disconnect());
      segmenter.current = seg;
    } catch (e) {
      console.warn("Audio capture failed", e);
      void audio.close();
      media.getTracks().forEach((t) => t.stop());
      h.current.onError("We couldn't start listening in this browser. Type what you spent instead.");
      return;
    }
    ctx.current = audio;
    stream.current = media;
    cancelled.current = false;
    everything.current = [];
    pending.current = [];
    phraseCount.current = 0;
    peak.current = 0;
    startedAt.current = Date.now();
    live.current = true;
    setSeconds(0);
    setState("recording");
    if (h.current.onPreview && previewSupported()) stopPreview.current = startPreview((t) => h.current.onPreview?.(t));
    timer.current = window.setInterval(() => {
      const s = Math.floor((Date.now() - startedAt.current) / 1000);
      setSeconds(s);
      if (s >= MAX_RECORD_S) stop(); // long enough: finish instead of recording forever
    }, 250);
  }, [state, send, stop]);

  return { state, seconds, level, silent, start, stop, cancel };
}
