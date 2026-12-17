"""Make the sample product-page screenshot used by "Try a sample screenshot" on the Buy tab:
frontend/public/samples/product-earbuds.png

It is a generic, made-up shop page (no real store's logo or layout) for a product whose page shows a big "60% off"
against an MRP that is more than twice the usual price. That is the case the "Fake discount" card is built for.
Run from the repo root:  python tools/make_sample_product.py   (needs Pillow and a TrueType font with the rupee sign).
"""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent.parent / "frontend" / "public" / "samples" / "product-earbuds.png"
FONT_CANDIDATES = [  # any TrueType font that has the rupee sign (U+20B9)
    "/usr/share/fonts/google-noto-vf/NotoSans[wght].ttf",
    "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "C:/Windows/Fonts/segoeui.ttf",
]


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    for path in FONT_CANDIDATES:
        if Path(path).exists():
            f = ImageFont.truetype(path, size)
            if bold:
                try:  # a variable font: pick the Bold instance
                    f.set_variation_by_axes([700])
                except (OSError, AttributeError):
                    pass
            return f
    raise SystemExit("No TrueType font with the rupee sign found; edit FONT_CANDIDATES.")


W, H = 750, 1334
img = Image.new("RGB", (W, H), "#ffffff")
d = ImageDraw.Draw(img)

# top bar with a made-up shop name and a search box
d.rectangle([0, 0, W, 150], fill="#2b3a67")
d.text((36, 28), "ShopMart", font=font(44, True), fill="#ffffff")
d.rounded_rectangle([36, 88, W - 36, 134], radius=10, fill="#ffffff")
d.text((56, 98), "Search earbuds, phones, shoes", font=font(26), fill="#8a8f98")

# product picture: a simple earbuds case drawn with shapes
d.rectangle([0, 150, W, 760], fill="#eef1f6")
d.rounded_rectangle([225, 300, 525, 560], radius=70, fill="#1c1f26")
d.rounded_rectangle([245, 320, 505, 380], radius=40, fill="#2a2e38")
d.ellipse([330, 430, 420, 520], fill="#3a3f4b")
d.ellipse([150, 520, 240, 610], fill="#1c1f26")
d.ellipse([510, 520, 600, 610], fill="#1c1f26")
d.rounded_rectangle([36, 180, 210, 232], radius=8, fill="#d6322b")
d.text((52, 190), "Best Seller", font=font(28, True), fill="#ffffff")

# title, rating, price block
d.text((36, 790), "boAt Airdopes 141 Bluetooth Truly", font=font(34, True), fill="#111111")
d.text((36, 834), "Wireless Earbuds, 42H Playback, ENx", font=font(34, True), fill="#111111")
d.text((36, 878), "Technology, Beast Mode (Bold Black)", font=font(34, True), fill="#111111")
d.text((36, 940), "4.1 out of 5   (1,23,456 ratings)", font=font(28), fill="#1d6fb8")

d.text((36, 1010), "-60%", font=font(64, True), fill="#d6322b")
d.text((196, 1002), "\u20B91,799", font=font(78, True), fill="#111111")
d.text((36, 1096), "M.R.P.:", font=font(28), fill="#5b6068")
mrp = "\u20B94,490"
mrp_font = font(32)
d.text((150, 1092), mrp, font=mrp_font, fill="#5b6068")
box = d.textbbox((150, 1092), mrp, font=mrp_font)
d.line([box[0], (box[1] + box[3]) // 2 + 2, box[2], (box[1] + box[3]) // 2 + 2], fill="#5b6068", width=3)
d.text((36, 1142), "Inclusive of all taxes", font=font(26), fill="#5b6068")

# buttons
d.rounded_rectangle([36, 1196, W - 36, 1256], radius=30, fill="#ffd814")
d.text((W // 2 - 68, 1208), "Add to cart", font=font(32, True), fill="#111111", anchor=None)
d.rounded_rectangle([36, 1268, W - 36, 1322], radius=27, fill="#ffa41c")
d.text((W // 2 - 56, 1278), "Buy now", font=font(30, True), fill="#111111")

OUT.parent.mkdir(parents=True, exist_ok=True)
img.save(OUT, optimize=True)
print("wrote", OUT, img.size)
