/* Read the text inside a QR code from a camera frame or an image file, in the browser. Nothing is uploaded.
   Uses the built-in BarcodeDetector where it exists (Chrome on Android), else the small jsQR library
   (iPhone Safari has no BarcodeDetector). */

import jsQR from "jsqr";

type Detector = { detect: (src: ImageBitmapSource) => Promise<{ rawValue: string }[]> };
type DetectorCtor = new (opts: { formats: string[] }) => Detector;

let cachedDetector: Detector | null | undefined;
function nativeDetector(): Detector | null {
  if (cachedDetector !== undefined) return cachedDetector;
  const Ctor = (globalThis as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
  try {
    cachedDetector = Ctor ? new Ctor({ formats: ["qr_code"] }) : null;
  } catch {
    cachedDetector = null;
  }
  return cachedDetector;
}

/** Largest side we hand to jsQR: big photos are slow, but a small QR inside a big screenshot needs the detail. */
const SCALES = [1200, 2400];

function sizeOf(source: ImageBitmap | HTMLVideoElement): [number, number] {
  return source instanceof HTMLVideoElement ? [source.videoWidth, source.videoHeight] : [source.width, source.height];
}

function scan(source: ImageBitmap | HTMLVideoElement, maxSide: number): string | null {
  const [w, h] = sizeOf(source);
  if (!w || !h) return null;
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return jsQR(img.data, img.width, img.height, { inversionAttempts: "attemptBoth" })?.data ?? null;
}

/** Decode from anything drawable (an ImageBitmap or a playing <video>). Returns null when no QR is found. */
export async function decodeQr(source: ImageBitmap | HTMLVideoElement): Promise<string | null> {
  const native = nativeDetector();
  if (native) {
    try {
      const found = await native.detect(source);
      if (found[0]?.rawValue) return found[0].rawValue;
    } catch {
      /* fall through to jsQR */
    }
  }
  const [w, h] = sizeOf(source);
  const longest = Math.max(w, h);
  for (const maxSide of SCALES) {
    const hit = scan(source, maxSide);
    if (hit) return hit;
    if (longest <= maxSide) break; // already tried at full size
  }
  return null;
}

export async function decodeQrFile(file: File): Promise<string | null> {
  if (!file.type.startsWith("image/")) throw new Error("Please choose a photo or screenshot of the QR code.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("We couldn't open that image. Try another photo.");
  }
  try {
    return await decodeQr(bitmap);
  } finally {
    bitmap.close();
  }
}
