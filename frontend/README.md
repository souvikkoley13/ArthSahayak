# ArthSahayak frontend

Next.js 16 (App Router, Turbopack), React 19, Tailwind 4, TypeScript strict.

```bash
cp .env.example .env.local     # NEXT_PUBLIC_API_URL -> the FastAPI backend
npm install
npm run dev                    # http://localhost:3000
npm run lint && npm run typecheck && npm test && npm run build
```

## Layout

- `app/` pages: `check`, `buy`, `how` (and `page.tsx`, the fallback behind the landing rewrite).
- `components/Dock.tsx` the one floating dock shared by every page (spring magnify, rim light, pollen burst).
- `components/Ambient.tsx` fixed background: moss roots image, vapor shader that parts around the cursor, pollen trail.
- `public/landing/` the static 3D landing page served at `/` (see its README and `licenses/`). `public/bg/moss.webp` is a render of its roots.
- `lib/` API client and zod contract, demo data, text segmenter, image helper.

Design rule: spacing and type scale with viewport height (`.page-fit`, `.fit-stack`), so the first view fits without a scrollbar.
