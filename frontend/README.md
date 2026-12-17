# ArthSahayak frontend

Next.js 16 (App Router, Turbopack), React 19, Tailwind 4, TypeScript strict.

```bash
cp .env.example .env.local     # NEXT_PUBLIC_API_URL -> the FastAPI backend
npm install
npm run dev                    # http://localhost:3000
npm run lint && npm run typecheck && npm run build
```

## Tests

`npm test` runs the vitest unit tests in `tests/` (QR rules, diary maths, wishlist timing, the localStorage store, the API contract). They need no browser and no API.
`LIVE_API=http://localhost:8000 npm test` also sends real requests to a running API and parses the answers with the app's own zod schemas (`LIVE_VISION=1` adds one real Gemini read).

## Layout

- `app/` pages: `check` (Message and UPI QR modes), `buy` (Check and Wishlist views), `diary`, `how` (and `page.tsx`, the fallback behind the landing rewrite).
- `components/QrCheck.tsx`, `QrScanner.tsx` the QR mode and its camera pop-up (a modal `<dialog>`); `Wishlist.tsx` the wishlist view; `ModeTabs.tsx` the segmented switch under a page title.
- `components/Dock.tsx` the one floating dock shared by every page (spring magnify, rim light, pollen burst).
- `components/Ambient.tsx` fixed background: moss roots image, vapor shader that parts around the cursor, pollen trail.
- `public/landing/` the static 3D landing page served at `/` (see its README and `licenses/`). `public/bg/moss.webp` is a render of its roots.
- `lib/` API client and zod contract, demo data, text segmenter, image helper, and the semi-final logic: `upi.ts` (QR rules), `qr.ts` (decoding), `diary.ts`, `wishlist.ts`, `impact.ts` ("money kept"),
  `store.ts` (a validated localStorage store with a React hook, safe when storage is blocked).
- `public/samples/` the demo QR codes and a sample product page (regenerate with `tools/make_sample_qrs.py` and `tools/make_sample_product.py`).

Design rule: spacing and type scale with viewport height (`.page-fit`, `.fit-stack`), so the first view fits without a scrollbar.

## Design system (liquid glass + neo-brutalism)

Glass is the surface, brutalism is the signal (details and rules in `docs/DETAILS.md`, "Visual system"). In `app/globals.css`:

- **Glass:** the pale liquid-glass recipe is applied to `.plate`, `.mesh-*` and every `bg-paper border-line` card (bevel, glare,
  blur/saturate). `.lg-chip` is the same recipe for small controls, `.lg-field` / `.brut-well` for inputs and wells.
- **Brutalism, hairline tier:** `.brut-tag` (+ `.brut-red/.yellow/.lime/.white` fills). **Block tier:** `.brut`, `.brut-btn`,
  `.brut-stamp`, `.brut-pop`, `.flag-mark`. Solid colour, 2 px outline, 2 px hard shadow, snappy motion.
- **Colour meaning:** red = scam / flagged, yellow = look closer or act, lime = safe / saved, cream = neutral. Do not add other uses.
- **Rule of thumb:** a new container is glass; only the one thing in it that must be noticed is a brutalist block.
- Add new surfaces with the existing classes instead of ad-hoc `border-white/..` / `bg-white/..` utilities, so every page stays consistent.
