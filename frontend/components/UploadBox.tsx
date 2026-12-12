"use client";

import { useRef, useState } from "react";
import { fileToBase64Jpeg } from "@/lib/image";

interface Props {
  /** Called with raw base64 JPEG, or null when the screenshot is removed. */
  onChange: (b64: string | null) => void;
  disabled?: boolean;
}

export default function UploadBox({ onChange, disabled = false }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!file.type.startsWith("image/")) {
      setError("That file isn't an image. Please choose a PNG, JPG or WebP screenshot.");
      return;
    }
    setBusy(true);
    try {
      const b64 = await fileToBase64Jpeg(file);
      setPreview(`data:image/jpeg;base64,${b64}`);
      setFileName(file.name);
      onChange(b64);
    } catch (e) {
      setError(e instanceof Error ? e.message : "We couldn't read that image.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  function remove() {
    setPreview(null);
    setFileName("");
    setError(null);
    onChange(null);
  }

  return (
    <div className="inline-flex flex-col items-start">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
        disabled={disabled}
        onChange={(e) => void handleFile(e.target.files?.[0])}
      />

      {preview ? (
        <div className="flex items-center gap-3 rounded-2xl border border-white/15 bg-white/[0.07] p-2 pr-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={preview}
            alt="Screenshot you uploaded"
            width={44}
            height={44}
            className="size-11 shrink-0 rounded-xl border border-line object-cover"
          />
          <div className="min-w-0 max-w-44">
            <p className="truncate text-xs font-semibold text-onbg">{fileName || "Screenshot"}</p>
            <button
              type="button"
              onClick={remove}
              disabled={disabled}
              className="mt-0.5 inline-flex min-h-8 items-center text-xs font-semibold text-scam underline underline-offset-2 disabled:opacity-60"
            >
              Remove screenshot
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (!disabled) void handleFile(e.dataTransfer.files?.[0]);
          }}
          disabled={disabled || busy}
          className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium transition disabled:opacity-60 ${
            dragging
              ? "border-white/60 bg-white/15 text-onbg"
              : "border-white/15 bg-white/[0.07] text-onbg hover:bg-white/15"
          }`}
        >
          <svg viewBox="0 0 20 20" fill="none" className="size-4 shrink-0 text-onbg-soft" aria-hidden="true">
            <path
              d="M15.5 9.8L9.6 15.7C8.2 17.1 5.9 17.1 4.5 15.7C3.1 14.3 3.1 12 4.5 10.6L10.8 4.3C11.7 3.4 13.2 3.4 14.1 4.3C15 5.2 15 6.7 14.1 7.6L8.2 13.5C7.8 13.9 7.1 13.9 6.7 13.5C6.3 13.1 6.3 12.4 6.7 12L12.1 6.6"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>{busy ? "Preparing…" : "Attach screenshot"}</span>
        </button>
      )}

      {error && (
        <p role="alert" className="mt-2 text-xs font-medium text-scam">
          {error}
        </p>
      )}
    </div>
  );
}
