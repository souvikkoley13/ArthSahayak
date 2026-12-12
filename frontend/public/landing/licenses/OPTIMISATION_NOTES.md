# Sylva "Living Green" hero — performance pass (MIT source: @designcodeio/threeui)

`orig/`   untouched copy of `inner-green-3d.html` + `inner-green-assets/`
`final/`  optimised copy (same assets). `sylva-optimisation.patch` = the full diff.
`harness.html` benchmark + pixel-diff rig (see bottom).

## What changed (every change produces the same pixels)
| # | Change | Why it is identical |
|---|---|---|
| 1 | Liquid-metal buttons: while `hover <= 0.0015` skip the metal pass and the whole softening chain (down + up to 8 blur passes); clear `T_s1` once instead | At that hover the shader already returns `(0,0,0,pill)` for every pixel, so the softened metal is exactly 0 and the composite multiplies it away. Two buttons ran this at 30 Hz forever. |
| 2 | Bark shader: moss mottling only where `m > 0`, wood/lichen noise only where `m < 1` (about 19 of ~52 noise lookups skipped on moss-covered pixels) | When `m == 1` wood and lichen are multiplied by `0` and `mix(a,b,1) == b`; `m == 0` likewise for moss |
| 3 | Mask test (`uAlpha * maskAt`) moved from the end of bark/grass/fern shaders to the start | Same discard condition, just before the lighting maths instead of after. No-op for the near root (mask off) |
| 4 | Moss blade geometry: 7 vertices / 5 triangles instead of 8 / 6 | The 4th rung's two vertices coincide at the tip (`w = 0.5(1-t²) = 0`), so one triangle had zero area. ~250k blades: 17% fewer triangles |
| 5 | No per-frame array allocations (bloom radii, mouse follow) | Same numbers |
| 6 | `<link rel=preload>` for the font, both card images and three.js | Starts the downloads earlier; no visual effect |
| 7 | `CULL_FAR_WALLS` (default **true**; set false for pixel-identical): drop the hidden far wall of the big tubes before shading | Not bit-identical (0-3 pixels per frame, invisible); see numbers |

## Results (AMD Radeon 740M, Chrome via the app's browser pane, 1280x800 viewport, DPR forced to 2 so the GPU is the bottleneck)
| build | frame time | fps |
|---|---|---|
| original | 30.7 ms | 32.6 |
| final with `CULL_FAR_WALLS = false` | 26.7 ms (-13%) | 37.4 (+15%) |
| final (default, `CULL_FAR_WALLS = true`) | 23.7 ms (-23%) | 42.3 (+30%) |

At DPR 1 this GPU hits the 144 Hz vsync cap with the original, so the gain only shows on weaker / hi-DPI devices (phones). JS time per frame is ~0.5 ms either way: the page is GPU-bound.

## Pixel check (frozen virtual clock, seeded Math.random, canvases read back with preserveDrawingBuffer)
| scenario | moss scene canvas | liquid buttons |
|---|---|---|
| desktop pose A, hover+press+leave | 0 px differ | 0 px differ |
| desktop pose B (pointer top-right) | 0 px differ | 0 px differ |
| desktop pose C (pointer bottom-left) | 1 px differs by 1/255 | 0 px differ |
| mobile layout 375x812 | 0 px differ | 0 px differ |
| rest state, mid-intro with hover | 1 px differs by 1/255 | 0 px differ (hovered metal varies run-to-run even in the original) |
`CULL_FAR_WALLS = true`: 0-2 px at desktop, 3 of 779,400 px (max 30/255) on mobile. A first attempt that culled back faces on the whole shell changed ~86 px at the arch crown (open tube end), so ends are kept double-sided.
Not covered: a real GPU other than the one above; the intro CSS transitions (untouched).

## Fit to the page (requested): no scrollbar
`--u` (the design unit) was `100vw / 1600`, and the hero had `min-height: 880u`, so any window wider than 1.82:1 (e.g. 1862x975) overflowed and showed a scrollbar. It is now `min(100vw / 1600, 100svh / 880)` (and the same inside the >=1900px rule), so the 1600x880 frame scales to whichever dimension is tighter and the moss roots grow to cover the sides. Checked: 1862x975, 1920x900, 1366x768 and 1280x800 report `scrollHeight == clientHeight` and no horizontal overflow; 1280x800 is still pixel-identical to the original. The narrow (<900px) one-column layout is unchanged: it is a tall scrolling page by design.

## Not changed on purpose
* No WebGL fallback (requested). The page still shows "WebGL2 is required" if WebGL2 is missing.
* Images left as shipped (lossless re-compression tool not available; re-encoding would alter pixels).
* The dock's per-frame `getBoundingClientRect` reads: they are what makes the magnify spring follow moving pills.

## Reproduce
```bash
cd threeui-sandbox && python3 -m http.server 8766 --bind 127.0.0.1
# open /harness.html?t=orig&dpr=2   or   ?t=final&dpr=2   then in the console: await __bench(5,false)
# pixel diff: /harness.html?t=orig&fake=300&px=0.95&py=-0.9 -> __snap('A');  then t=final same URL -> await __cmp('A')
```
