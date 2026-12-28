# ĐUA DZỊT 2027 — art direction

## Decision

Keep the look the game already has and extend it: **hand-drawn SVG, thick dark outlines, flat fills with one
shade, baked to sprite sheets** (`docs/race-fx.md`). The research looked at stylised 3D and 2.5D; neither
would be more readable for eight named ducks on a shared Teams screen, and the six new events needed
characters, not a renderer.

| Option | Verdict |
|---|---|
| Extend the 2D Race FX style | **chosen**: one coherent look, no new runtime, new art in days |
| Stylised 3D (Three.js) | rejected: new pipeline for ducks, cosmetics and 43 existing sheets; names get smaller |
| 2.5D parallax river | later, as decoration only |

## Rules for a new piece

1. **One silhouette per idea.** The crocodile is a jaw and two eyes; the UFO is a dome and a beam.
2. **Readable at 60 % zoom.** Every sheet is checked on the desktop canvas and the mobile canvas.
3. **The duck stays the star.** An effect sits next to, under or over a duck; it never hides the name.
4. **Colour says direction.** Green pill and "▲" for faster, red pill and "▼" for slower, as in S3.17.
5. **The banner says the rule.** Icon, name, one line of rule, a 3-2-1 count. Victims are named on it.
6. **No emoji as art, no gradient doing a drawing's job.**
7. **Reduced motion keeps the information.** Sprites, pills, banner and callouts stay; flights, spins,
   glitch flicker and screen weather are skipped.

## The six new shows

| Event | Telegraph (2.5 s warning) | Payoff |
|---|---|---|
| CÁ SẤU SĂN MỒI | two eyes surface behind the pack and close in | the crocodile snaps at whoever is last; sweat and a "+14 %" pill move with every `CHASE` beat |
| VỊT MẸ ĐIỂM DANH | she swims up through the pack, hearts in her wake | she leads; the pack closes up in two columns; each duck answers the roll call |
| TICKET P0 | a ticket hangs under the banner; the first holder is ringed ("SẮP DÍNH P0") | the ticket drops with a countdown ring, flies on every `PASS`, and on `BLOW` the holder sits down under a "ĐANG FIX" sign |
| THỦY QUÁI QUẮC-KEN | the water darkens, bubbles, a shadow with two eyes; victims are ringed ("BỊ NHẮM") | a tentacle next to every grabbed duck: "QUĂNG!" or "ĐẬP!" |
| ĐĨA BAY | a scout saucer sweeps a searchlight; the two ducks of the pair are ringed in the pair's colour and joined by a dashed line | both lifted in the beam, swapped at the `SWAP` beat, dropped |
| ROLLBACK PRODUCTION | the banner is an incident alert; the picture starts to tear | scanlines, "◀◀" counting the seconds back, wakes thrown ahead of the ducks, then a "ĐÃ ROLLBACK." stamp |

Screenshots of each, from the `/dev/race-fx` simulator: `docs/2027/screenshots/`.

## Assets

- 13 new sheets (`river-croc`, `river-croc-lurk`, `river-panic`, `river-mother`, `river-heart`, `river-ticket`,
  `river-fixing`, `river-error-burst`, `river-tentacle`, `river-quacken-shadow`, `river-ufo`, `river-beam`,
  `river-rewind`) and 6 icons, drawn in `scripts/race-fx/river-art-2027.ts`, listed in
  `lib/race-fx/manifest.ts`, baked by `pnpm race:fx` into `public/race-fx/`.
- All art is original and generated from source in this repository. **No third-party assets were added.**
- New sheets have 8 or 16 frames: Phaser reads the empty cells of a short last row as frames and a 12-frame
  loop on the 8-column grid blinks.

## Typography and HUD

Unchanged: the existing race HUD fonts and the comic callout style. The danger zone uses the existing red of
the Scar; the incident report uses the page's own card style, no new palette.
