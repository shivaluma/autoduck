# Race FX v2

Visual layer of the Phaser race canvas (`components/racing/phaser-race-canvas.tsx`). Purely cosmetic: nothing here reads into the simulation.

## Assets
- `lib/race-fx/manifest.ts` lists every sprite sheet (key, frames, fps, size, loop), item icon and bank decor. Both the generator and the canvas read it.
- `scripts/race-fx/art.ts` has one hand-drawn SVG per entry, in a 256×256 viewBox, using the cosmetics kit. Each animation's period equals its sheet duration (`frames / fps`), so loops are seamless and one-shots play exactly once.
- `pnpm race:fx` bakes the SMIL animation into sprite sheets (`public/race-fx/sheets`) and writes the static icons and decor. Generation fails on:
  - duplicate SVG ids
  - kebab-cased SMIL attributes
  - malformed timelines (keyTimes must start at 0, end at 1 and match the number of values; browsers silently ignore them otherwise).
- `/dev/race-fx` runs the river event simulator (below), plays every loop, re-fires every one-shot and shows the icon, decor and callout styles.

## In the canvas (`components/racing/race-fx.ts`)
- **World:** grass meadow, sand banks, layered water, sun glints (particles near the camera), seeded decor, checkered start/finish, boost gates with chasing chevrons.
- **Themes** (`lib/race-fx/themes.ts`): each race picks one at random, seeded by its race id (`pickRaceTheme`) so live viewers and replays agree. A theme sets the ground (tufts or a neon city grid), bank and water colours, foam, currents, glint/wake tints, weighted bank/water decor and optional screen-space weather. Purely visual, so no balance bump. Force one with the canvas `theme` prop or the THEME picker in `/dev/race-lab`.

  | Theme | Look | Weather |
  |---|---|---|
  | 🌿 Duck Pond | the original meadow river | — |
  | 🌃 Neon Canal | night city grid, magenta/cyan neon banks, lamps, signs, rooftops, buoys | neon rain |
  | 🌸 Sakura Garden | jade water, stone banks, cherry trees, lanterns, koi, petal rafts | falling petals |
  | ❄️ Aurora Glacier | snowfield, ice banks, snowy pines, snowmen, ice floes, penguins | snowfall |
  | 🌴 Sunset Lagoon | turquoise shallows, wide beach, palms, tiki torches, hibiscus, coconuts | golden motes |
- **Crowd** (`components/racing/race-crowd.ts`): cartoon fans along both banks whose faces are the competitors' real avatars (`avatarUrl`, ghosts excluded). Real players' avatars load through `/api/avatars/[userId]`, a same-origin proxy that only fetches the URL stored on that user, because Google, Slack and R2 send no CORS headers and WebGL can't read them directly. If loading still fails, the fan gets an initials face. The layout is seeded (`planCrowd`), and bank decor is kept out of crowd spans. Fans sway and clap while they wait, raise their arms as the pack passes, and jump and throw confetti when their own duck goes by. With reduced motion they stand still.
- **Ducks:**
  - bob on the water, lean into turns, foam wake particles (busier while boosting)
  - medal rank badges and icon loadout badges (used items pop away)
  - wild-item badge
  - status overlays:

    | Effect | Overlay |
    |---|---|
    | Nitro, Mini Nitro, Predator Rush | Nitro flame |
    | Tailwind, Magnet, Draft Fin, Paddle Burst | Wind streaks |
    | Bubble Shield, Mini Bubble | Shield bubble |
    | Slowed | Dizzy stars |
    | Silenced | Muted marker |
    | Feather | Orbiting feathers |
    | Targeted by a rocket | Target lock |
- **Objects:** animated Quack, Golden and Chaos boxes; hazards; rockets oriented along their flight path with a smoke trail; floating banana peels.
- **Events:** one-shot effect, spark particles, comic callout ("BOOM!", "NITRO!", "SLIP!", "+1 QP"), and camera shake/flash on big hits. Effects are scaled by `FX_SCALE` for the pack-framing camera.
- **River events** (`components/racing/river-event-fx.ts`; copy in `river-event-copy.ts`; art in `scripts/race-fx/river-art.ts` and `river-art-2027.ts`): a banner plate drops in with the event's icon, hazard tape, a line that states the rule and a 3-2-1 count while the event is announced, then a timer bar while it runs. The banner and every other screen-space prop of the events are drawn at their natural size whatever the camera zoom is. The screen gets a tint and, for some events, weather.

  The four events of engine S3.17 put a sprite and a "▲ +13%" / "▼ -22%" pill on every duck they speed up or slow down:

  | Event | Icon | On the duck |
  |---|---|---|
  | Flash flood | `river-flood` | `river-surf` wave pushing from behind, sized by the push; splashes; rain |
  | Whirlpool | `river-whirlpool` | `river-vortex` under the duck; the duck wobbles |
  | Gust | `river-gust` | `river-gust` curls behind (tailwind, green) or in front (headwind, red, flipped) |
  | Bread rain | `river-bread` | `river-bread` loaf to chase; "NOM!" callouts and splashes |

  The six events of the 2027 edition (engine S3.18, contract in `docs/2027/06-race-mechanics.md`) each have a show of their own in `components/racing/river-events/`, driven by `RIVER_EVENT_WARNING` (telegraph), `RIVER_EVENT_STARTED`, the `RIVER_EVENT_BEAT`s and `RIVER_EVENT_ENDED`. Quacken, UFO and Ticket P0 name their targets on the warning's tick (`MARK` beats): each named duck wears the `target-lock` ring and a label until the event starts, and the banner lists the names when the canvas gives `duckName`:

  | Event | Icon | Telegraph (warning) | Event | Sheets |
  |---|---|---|---|---|
  | Crocodile | `river-crocodile` | two eyes surface behind the pack and close in | the crocodile snaps at the tail of the duck in last place, which sweats and carries its "+14%" pill; each `CHASE` beat moves crocodile, sweat and pill to the new last duck ("ĐỔI MỒI!"); it dives when the event ends | `river-croc-lurk`, `river-croc`, `river-panic` |
  | Mother Duck | `river-mother-duck` | she swims up through the pack from behind, hearts in her wake | she leads at the front while the engine closes the pack up behind her (same order, about half the gaps); every duck gets a heart and answers the roll call front to back ("CÓ!"); she swims off at the end ("GIẢI TÁN!") | `river-mother`, `river-heart` |
  | Ticket P0 | `river-ticket-p0` | a P0 ticket hangs under the banner, looking for an assignee; `MARK` rings the duck it will land on ("SẮP DÍNH P0") | `ASSIGN`: the ticket drops on its holder with a countdown ring and the seconds left; `PASS`: it flies to the next duck ("REASSIGNED!") and the ring is re-timed from the beat; `BLOW`: a burst of error marks, the holder sits behind a laptop ("ĐANG FIX…"). The banner's timer shows the fuse, then the penalty | `river-ticket`, `river-error-burst`, `river-fixing`, `river-panic`, `target-lock` |
  | Quacken | `river-quacken` | the water darkens, bubbles, a huge shadow with two eyes under the pack; `MARK` rings each duck it has picked ("BỊ NHẮM") and tentacle tips test the surface next to them | a tentacle bursts out next to every grabbed duck. `FLING`: the duck leaves the water in a tumbling arc, its shadow still on the river, and lands with a splash; `SLAM`: the tentacle comes down on the duck, which is flattened, half dunked and dizzy | `river-quacken-shadow`, `river-tentacle`, `target-lock`, `dizzy`, `splash` |
  | UFO | `river-ufo` | a scout saucer under the banner sweeps a searchlight; `MARK` rings the two ducks of a pair in the pair's colour and joins them with a dashed line | `ABDUCT`: a saucer over each duck of the pair, the duck lifted and shrunk in the beam; the two beams of a pair share a colour and a dashed line joins their saucers. `SWAP`: the saucers carry the ducks across and drop them, one upside down for a moment; "LÊN HẠNG!" / "TỤT HẠNG!" | `river-ufo`, `river-beam`, `target-lock` |
  | Rollback | `river-rollback` | the banner is the incident alert ("SỰ CỐ PRODUCTION!"); the picture starts to tear | tape scanlines and glitch bars, a "◀◀" glyph counting back the seconds, wakes thrown ahead of the ducks; a "ĐÃ ROLLBACK." stamp when it ends. All of it in the game's comic style, so it never reads as a real browser or OS error | `river-rewind` |

  How the shows are built (`river-events/stage.ts`):
  - A show creates everything through a **scope**; clearing the scope removes its sprites, timers, tweens, emitters and per-frame callbacks. The stage clears every scope when the event ends, when the next one is announced, when the race finishes, when the event is overdue in race time (its `ENDED` never came), on `RiverEventFx.reset()` (call it after a replay seek) and on scene shutdown. Nothing depends on `RIVER_EVENT_ENDED` arriving.
  - A show that lifts, dunks, shrinks or flips a duck asks the stage for a **rig**: the duck's `avatarNode` moves into a wrapper container the show owns, with a shadow on the water under it. The canvas keeps bobbing and leaning the avatar itself, so the two never fight over a property; releasing the rig puts the avatar back at its old index. Name tag, rank badge and loadout icons stay on the duck's own container, so they are never hidden or moved.
  - The canvas gives `duckView(playerId)` (`root` plus the optional `avatarNode`) and, optionally, `allDucks()` and `duckName(playerId)` (for the names on the warning banner). Without `allDucks` the shows only know the ducks named in events so far (Mother Duck's hearts and roll call and the reversed wakes of the rollback want the whole field).
  - Sheets baked on the 8-column grid must have 8 or 16 frames (or the animation must name its frame range): Phaser reads the empty cells of a short last row as frames, and a loop blinks.

  `/dev/race-fx` has a **river event simulator** (`river-events/simulator.ts`): fake ducks and a fake engine that sends the contract's event sequence with its timing, with buttons for every event, reduced motion, the mobile canvas, 6 to 12 ducks, and for the ways an event can be cut short (race finished, stream cut, seek).
- **Reduced motion:** with `prefers-reduced-motion`, particles, bobbing, shakes and flashes are skipped; callouts fade in place. River event shows keep their sprites, pills, banner and callouts but skip flights, lifts, spins, glitch flicker and screen weather.

Item icons are also used in the UI through `components/racing/race-item-icon.tsx`: the loadout picker, the rules guide and the wild-item panel.
