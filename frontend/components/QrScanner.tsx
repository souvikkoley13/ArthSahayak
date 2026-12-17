"use client";

import { useEffect, useRef, useState } from "react";
import { decodeQr } from "@/lib/qr";

interface Props {
  /** Called once, with the text inside the first QR code the camera sees. */
  onResult: (raw: string) => void;
  onClose: () => void;
  /** "Use a photo instead": the parent opens its file picker. */
  onPickPhoto: () => void;
}

type State = "starting" | "scanning" | "blocked" | "unsupported";

/* The camera pop-up: a modal <dialog> with the back camera, read on the phone every ~350 ms until a QR is found.
   It is only mounted while open, so the camera and its timer exist only then and are always released. */
export default function QrScanner({ onResult, onClose, onPickPhoto }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const onResultRef = useRef(onResult);
  const [state, setState] = useState<State>(() =>
    typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function" ? "starting" : "unsupported",
  );

  useEffect(() => {
    onResultRef.current = onResult;
  }, [onResult]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    // No cleanup: removing the element from the page closes it. Calling close() here would fire the dialog's
    // "close" event and tell the parent the user dismissed it (React's dev double-effect did exactly that).
  }, []);

  useEffect(() => {
    if (typeof navigator.mediaDevices?.getUserMedia !== "function") return;
    let stream: MediaStream | null = null;
    let timer = 0;
    let stopped = false;
    let busy = false;

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      } catch {
        if (!stopped) setState("blocked");
        return;
      }
      const video = videoRef.current;
      if (stopped || !video) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      video.srcObject = stream;
      try {
        await video.play();
      } catch {
        /* muted + playsInline normally plays; if the browser still refuses, frames may not arrive and the user can upload */
      }
      if (stopped) return;
      setState("scanning");
      timer = window.setInterval(async () => {
        const v = videoRef.current;
        if (busy || stopped || !v || v.readyState < 2) return;
        busy = true;
        try {
          const raw = await decodeQr(v);
          if (raw && !stopped) {
            stopped = true;
            onResultRef.current(raw);
          }
        } finally {
          busy = false;
        }
      }, 350);
    })();

    return () => {
      stopped = true;
      window.clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const problem = state === "blocked" || state === "unsupported";

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="qr-scan-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose(); // a tap on the dimmed backdrop
      }}
      className="m-auto w-[min(94vw,26rem)] max-h-[94svh] overflow-visible bg-transparent p-0 backdrop:bg-[#12150f]/80 backdrop:backdrop-blur-sm"
    >
      <div className="brut brut-white space-y-4 p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="brut-tag brut-yellow">UPI QR check</span>
            <h2 id="qr-scan-title" className="brut-headline mt-2 text-xl">
              Point the camera at the QR
            </h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close the camera" className="brut-btn brut-white !min-h-10 !px-3">
            Close
          </button>
        </div>

        {problem ? (
          <p role="alert" className="brut-well p-4 text-sm leading-relaxed">
            {state === "blocked"
              ? "The camera is blocked. Allow camera access for this site in your browser settings, or use a photo of the QR instead."
              : "This browser can't open the camera here (it needs a secure page and a camera). Use a photo of the QR instead."}
          </p>
        ) : (
          <div className="relative aspect-square w-full overflow-hidden rounded-[20px] border-2 border-[#12150f] bg-[#12150f]">
            <video ref={videoRef} muted playsInline aria-label="Camera view" className="size-full object-cover" />
            <div aria-hidden="true" className="pointer-events-none absolute inset-[14%]">
              <span className="absolute left-0 top-0 size-7 rounded-tl-lg border-l-4 border-t-4 border-[#ffd93d]" />
              <span className="absolute right-0 top-0 size-7 rounded-tr-lg border-r-4 border-t-4 border-[#ffd93d]" />
              <span className="absolute bottom-0 left-0 size-7 rounded-bl-lg border-b-4 border-l-4 border-[#ffd93d]" />
              <span className="absolute bottom-0 right-0 size-7 rounded-br-lg border-b-4 border-r-4 border-[#ffd93d]" />
            </div>
            {state === "starting" && (
              <p className="absolute inset-x-0 bottom-3 text-center text-sm font-semibold text-white">Opening the camera…</p>
            )}
          </div>
        )}

        <p role="status" className="text-sm leading-relaxed">
          {state === "scanning" ? "Hold steady, it closes by itself when it reads the code. " : ""}
          Nothing is uploaded: the QR is read on this phone.
        </p>

        <button type="button" onClick={onPickPhoto} className="lg-chip min-h-11 w-full rounded-full px-5 text-sm font-semibold">
          Use a photo or screenshot instead
        </button>
      </div>
    </dialog>
  );
}
