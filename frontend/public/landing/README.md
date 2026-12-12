# /landing — ArthSahayak landing page

Built from the ThreeUI "Sylva — Living Green" hero (`@designcodeio/threeui`, MIT, © 2026 Meng To), optimised and
fitted to the viewport. Served at `/` through a rewrite in `next.config.ts` (and at `/landing/index.html`).
Licences and the list of performance changes are in `licenses/`. Card pictures are crops of the deck mock-ups; replace
them with real app screenshots later (`inner-green-assets/card-how.jpg`, `card-story.jpg`, about 1200 px wide).

- The result card (`card-how.svg`) shows the same 100/100 the app gives for Priya's scam message.
- The cards are liquid glass (bevel, glare, pointer-lit rim via `data-spec`); the Ethos card also bends what is behind it in
  Chromium through the `#liquid-lens` SVG filter, which switches itself off below 28 fps.
- The dock goes to `/check`, `/buy`, `/how` and the demo; the **play button opens `/buy?demo=priya`** (Before you buy).
