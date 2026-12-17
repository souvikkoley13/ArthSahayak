"""Make the three demo QR images in frontend/public/samples/.

Run once from the repo root:  pip install "qrcode[pil]"  then  python tools/make_sample_qrs.py
The texts must match QR_SAMPLES in frontend/app/qr/QrClient.tsx, so the upload demo and the sample buttons agree."""

from pathlib import Path

import qrcode

OUT = Path(__file__).resolve().parent.parent / "frontend" / "public" / "samples"
SAMPLES = {
    "qr-refund-scam.png": "upi://pay?pa=refund.desk2041@axl&pn=Customer%20Care&am=4999"
                          "&tn=Refund%20approved%20scan%20to%20receive&cu=INR",
    "qr-olx-scam.png": "upi://pay?pa=9876543210@ybl&pn=Rahul&am=12000&tn=OLX%20payment%20receive&cu=INR",
    "qr-canteen-safe.png": "upi://pay?pa=sharmacanteen@okaxis&pn=Sharma%20Canteen&mc=5812&cu=INR",
}

if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for name, text in SAMPLES.items():
        qrcode.make(text, box_size=8, border=3).save(OUT / name)
        print("wrote", OUT / name)
