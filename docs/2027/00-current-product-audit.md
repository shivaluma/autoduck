# ĐUA DZỊT 2027 — audit of the current product

Date: 2026-12-28. Source: the repository at `main` (`09f059e`), read only; the app was not run, so
statements about how the race *feels* are inferences from code and from the measured numbers in
`docs/balance/S3.17.md`, and are marked as such. An uncommitted S3.18 work-in-progress exists in the
working tree (`crates/race-protocol/src/events.rs`, `crates/race-core/src/sim/river.rs`); this audit
describes the committed S3.17 product.

## 1. What the product is

A weekly, automated duck race of about 57 s (target 56 s, hard stop 90 s:
`crates/race-core/src/config.rs`) for 2–16 ducks (`crates/server/src/live/start.rs`). The race picks the
week's losers through a Chaos card; Season 3 meta turns losers into Scars and Shields. Production is one
Rust binary (`crates/server`, axum + sqlx, one SQLite file) serving a Vite SPA (React 19.2, Phaser 4.2.1,
Tailwind 4: `package.json`).

| Layer | Where | Size / shape |
|---|---|---|
| Wire types, versions | `crates/race-protocol` | 72 event types and 49 `deny_unknown_fields` structs in `events.rs` |
| Engine | `crates/race-core` (`no_std`) | about 22,000 lines; the auto-use AI is about 4,700 of them (`auto_use/`), `js_math.rs` 1,600 (TS-compat only) |
| Browser engine | `crates/race-wasm`, `src/engine` (Web Worker) | same sources compiled to WASM |
| Tooling | `crates/race-cli` | balance modes, `drama`, fuzz, golden, corpus pins |
| Server | `crates/server` | live races over SSE, Season meta, cosmetics, boot guards |
| Canvas | `components/racing` | `phaser-race-canvas.tsx` 1,537 lines; FX, crowd, audio |
| Post-race | `src/race`, `components/racing/*-panel.tsx` | stats, combat encounters, timeline |

## 2. Engine model

- **Fixed step.** 60 Hz (`RACE_TICK_RATE`, `crates/race-protocol/src/versions.rs`). One `step_simulation`
  per tick in a fixed order: recorded manual inputs, auto-use execute, items, river events, movement,
  pickups, auto-use decide, collisions, ranks (`crates/race-core/src/sim/step.rs`).
- **State is 1-D plus a lane.** A duck is `progress` in 0..1, `lateral_offset` in −0.95..0.95, `speed`,
  `acceleration`, pacing segments and a rank (`sim/state.rs`). The 2-D river curve is render-only:
  `RaceTrack::sample` is documented as never called by the simulation (`track.rs`). There is one track,
  `river-01-v2`.
- **Progress only grows.** `duck.progress += js_max(0.0, speed × current × item × river × dt)`
  (`sim/step.rs`). The S3.17 river module states an event "never stops, reverses or teleports a duck"
  (`sim/river.rs` at `09f059e`).
- **Speed model.** Base speed 1/56 per second, ±3 % innate variation, four pacing segments of ±18 %
  smoothed along the track, random impulses every 0.5–1.1 s (`config.rs`, `sim/create.rs`). Collisions are
  a box test (0.009 progress × 0.18 lateral) giving a lateral push and a small speed loss
  (`sim/collisions.rs`); there are no rigid bodies.
- **Randomness.** FNV-1a + splitmix32 + xorshift32, named streams per purpose (`rng.rs`,
  `RNG_VERSION xs32-v1`); one RNG per duck plus streams such as `river-events`. Clippy `disallowed_*`
  lists are `forbid`den in the crate, std float methods are unreachable (`lib.rs`), maths is `libm`.
- **Content inside one race.** 9 prep items in a Speed > Defense > Attack > Speed triangle (2 per duck,
  3 credits), 8 wild items from Quack Boxes weighted by position, a Golden Box worth 1 QP, 4 hazard
  types, boost gates with tiered lanes, 4 seeded temperaments with grudges (`auto_use/brain.rs`), a
  "drama director" read used by the AI (`auto_use/director.rs`). Player-facing list:
  `src/season3/season3-rules-content.ts`.
- **Auto-use AI.** Every item is used by the engine; the AI knows the week's Chaos card
  (`auto_use/chaos_utility.rs`). A manual wild-item input path exists (`WILD_ITEM_MANUAL_INPUT`) but
  nobody has to press anything.
- **River events (S3.17).** Two different events per race out of four kinds, one announced at 36–54 % of
  the leader's progress and one at 74–84 %, 2.5 s warning, speed multipliers only (`sim/river.rs`).
- **Result.** Raw standings by finish time, ghosts excluded (`sim/result.rs`). The race ends when every
  duck has finished, so the fight for last is simulated and shown to the end.

## 3. Rendering and audio

- **Canvas.** One Phaser scene owns the frame loop; React does not (`phaser-race-canvas.tsx`). Positions
  come from a driver (`components/racing/drivers`): `recording` (stored DTRK track), `sim`/`live` (WASM
  engine in a worker, used when `hello.engineBuildId` matches) or `snapshot` (server snapshots every
  8 ticks: `crates/server/src/live/mod.rs`). Ducks ease to their target with an 85 ms time constant.
- **Camera.** `update()` targets the arithmetic mean of all duck positions and zooms to fit the
  horizontal spread, clamped to 0.62–1.08 (lines 1400–1421). `focusCamera(playerId, ms)` pulls it to one
  duck for 350–900 ms on item events and finishes; every finisher from 4th place down gets the same
  380 ms (line 1273).
- **HUD inside the canvas.** A top-left text label (`● LIVE · theme · 🎴 CHAOS TYPE`), a monospace text
  leaderboard of `ducks.slice(0, 12)` (line 927), a text event feed, a now-playing label. Rank badges are
  gold, silver, bronze, then neutral (`RANK_COLORS`).
- **Nothing marks who is losing.** The canvas reads the Chaos config only for its `type` string
  (line 231). There is no cut line, no highlight of the ducks the card would punish, no team or pair
  marking for DUO/CONSTRUCTORS and no Wanted marker for BOUNTY_HUNT. In a lobby of 13–16 ducks the last
  ranks are not in the canvas leaderboard at all.
- **FX pipeline.** Hand-drawn SVG baked to sprite sheets (`scripts/race-fx`, `lib/race-fx/manifest.ts`,
  `pnpm race:fx`), comic callouts, screen shake and flash on big hits, per-duck status overlays, river
  event banner with a 3-2-1 count, tint and weather (`components/racing/river-event-fx.ts`,
  `docs/race-fx.md`). `prefers-reduced-motion` is honoured.
- **Themes and crowd.** Five themes picked by race id (`lib/race-fx/themes.ts`); bank crowd whose faces
  are the competitors' avatars, with a seeded layout (`components/racing/race-crowd.ts`).
- **Audio.** Every sound effect is one synthesised oscillator sweep (`CUE_TUNING` in `race-audio.ts`,
  18 cues). Music is a single looping track for every race (`race-music.ts`). There is no crowd sound,
  no voice and no change in the music with race state.
- **Around the canvas.** The race page also renders a React leaderboard and an event timeline next to the
  canvas (`components/season3-race-view.tsx`), so rank and events are each shown twice.

## 4. Fairness and trust machinery

- **Seed.** 32 bytes from the OS, created when the host locks the week
  (`crates/server/src/season3/admin/seed.rs`, `actions.rs`). Re-seeding is allowed only after a failed
  race; old seeds are kept in `previousRaceSeeds`.
- **Commitment.** At `start-race` the resolved config (seed included) is serialised with JCS and
  `seedCommit = sha256(engineConfigJson)` is stored (`live/start.rs`, `race-core/src/digest.rs`). The
  config reaches clients only once the race is RACING (`LiveHelloFrame.configJcs`, `src/race/live-sync.ts`).
- **Digests.** `resultDigest` over a digest envelope, `eventsSha256`, a motion hash folded every 60th
  tick; the live stream carries a state hash every 60 ticks and the browser compares it with its own
  (`live/driver.rs`, `live-sync.ts`).
- **Verification API.** `verifyIntegrity` and `verifyResim` are exported by the browser engine
  (`src/engine/index.ts`). No page or component calls them (search of `src/pages` and `components`), and
  no UI shows the commitment before a race: the machinery exists but the audience never sees it.
- **Regression gates.** Frozen golden digests per version, 42 pinned corpus digests reproduced by the
  shipped WASM package, fuzzing with 2,000 normal and 2,000 adversarial configs per CI run, native and
  `wasm32-wasip1` test runs per architecture, a build-id self-check (`.github/workflows/rust.yml`).
- **Replays.** Every race stores a DTRK/1 track (per-tick quantised progress, speed, lateral, rank;
  `docs/replay-tracks.md`). The viewer plays the track and never re-simulates, so engine changes cannot
  alter an old race. Progress deltas are signed `i32`, so a track can already represent a duck moving
  backwards.
- **Operations.** Boot guards (lock, backup, integrity, schema, recovery of interrupted races), a slot
  registry of at most 3 live races, a per-race OS thread with `catch_unwind` (`live/driver.rs`).

## 5. Season meta

- **Chaos cards** (7): NORMAL (last 2), REVERSE (first 2), DUO, TRIPLE_ELIMINATION, CUT_LINE (bottom
  half), CONSTRUCTORS (two teams), BOUNTY_HUNT (`crates/race-core/src/chaos.rs`,
  `crates/race-core/src/meta.rs`). Chaos maps raw standings to a variable-length loser list.
- **Scars and Shields.** A loser gets a Scar; two Scars forge a Shield; a Shield confirmed before the
  race is always consumed. Under **Luật rừng** (`ShieldRule::PassDown`,
  `crates/server/src/season3/resolve.rs`) a saved loser's Scar passes to the next unshielded duck in
  danger order.
- **Predictions, QP, King.** One prediction per player (who finishes in the raw bottom 2), prediction
  points, Quack Points for wins, correct predictions and the Golden Box, King of the Pond with a streak,
  championship points N..1 (`season3/resolution.rs`, rules copy in `season3-rules-content.ts`).
- **Cosmetics.** 165 items in 12 slots and 5 rarities (`crates/server/data/cosmetic-catalog.json`),
  gacha and shop, no effect on the race.
- **Recap.** A generated weekly news text (`season3/news.rs`) and six "highlight" cards computed from
  events (`components/racing/post-race-stats-panel.tsx`): best item use, most attacked, most effective
  attacker, highest average speed, most time lost, overall efficiency.

## 6. Host and player flow

- **Host** (`src/pages/admin/season-3.tsx`, gated by `RACE_SECRET_KEY`): open the week (random or chosen
  Chaos card), lock preparation, start the race (Monday gate, with an off-schedule button), optional test
  race, optional "Đua lại" (`season3/admin/rerace.rs`). Three clicks in a normal week; resolution,
  recap, QP and replay storage are automatic.
- **Player** (`src/pages/season-3/index.tsx`): tabs for race prep (loadout, Shield, prediction), ranking,
  closet, shop, duckdex, news. Players who do nothing get an auto loadout (`season3/loadout.rs`) and
  still race.
- **Watching.** `/season-3/race/:id` shows the canvas, leaderboard and timeline live, then a 3 s
  celebration overlay naming the victims (`components/race-celebration.tsx`), the replay player, combat
  encounters, stats and timeline.

## 7. Tests and CI

- Rust: 32 integration test files in `crates/race-core/tests` (items, pickups, AI, Chaos, river
  events, replay track, RNG, pinned determinism) and 16 in `crates/server/tests` (live, recovery, Season
  meta, admin, boot guards).
- TypeScript: 8 node test files (`tests/`), lint, build, bundle check, cosmetics validation
  (`.github/workflows/ci.yml`).
- There is no automated test of the Phaser canvas. Playwright is a dev dependency used only by asset
  scripts (`scripts/render-contact-sheet.ts`, `scripts/cosmetics/sprites.ts`). Camera, HUD and FX changes
  are verified by eye in `/dev/race-lab` and `/dev/race-fx`.

## 8. The ten questions

### 8.1 What works exceptionally well

1. **Determinism with proof.** Few hobby products can show that native and WASM builds produce the same
   42 digests and that 4,000 fuzzed configs finish. This is the asset that makes weekly rule changes safe.
2. **Replays decoupled from the engine.** Stored tracks mean the 2027 engine can change anything without
   touching history.
3. **Measured drama.** `race-cli balance drama` turns "is it exciting" into numbers; S3.17 moved the
   share of races with no lead change after 75 % from 39.2 % to 26.8 % and published the trade-off.
4. **True zero input.** Auto loadouts, auto-use AI and a three-click host flow.
5. **Personal stakes on screen.** Colleagues' avatars as ducks and as the crowd, 165 cosmetics.

### 8.2 What feels dated (inference from code)

- Audio: oscillator beeps and one music loop.
- HUD: monospace text blocks and emoji strings inside a WebGL canvas.
- Camera: a centroid follow with brief pulls; no shot selection.
- The finish: every finisher gets a confetti puff and a `#n` callout; nothing builds to the result.

### 8.3 What creates real entertainment

- The stakes are social and negative: somebody in the room loses. `drama.rs` already treats last place
  as equal to the win.
- River events: public, telegraphed, race-wide, and measurably effective.
- Named item hits between colleagues (rocket, banana, horn) with callouts and grudges.
- Close finishes: 23.3 % of races have a photo finish for last place (< 150 ms, S3.17 table).

### 8.4 What adds complexity without visible payoff

- The item system is the largest part of the engine and the hardest to read on screen: descriptions
  such as "hãm tốc còn 12% trong 0.95s rồi 50% trong 0.65s" (`season3-rules-content.ts`) describe
  effects under one second long. S3.17 measured loadout-class win rates of 11.9–13.4 % against a
  chance rate of 12.5 %, so the choice matters little to the outcome while costing the most rules text.
- Six tallies run in parallel: championship points, Scars, Shields, King streak, prediction points
  and QP.
- Information is duplicated around the canvas (two leaderboards, two feeds).
- `ts-compat`, `js_math` and `collate_compat` remain only to keep `ENGINE_BUILD_ID` stable.

### 8.5 What gets repetitive over 52 weeks

- One track geometry, one music track, one camera behaviour, one finish sequence.
- Four event kinds, two per race: each kind appears in half of all races, about 26 times a year.
- Five themes change colours and decor, not behaviour.
- Post-race content is tables; the six highlight cards have fixed titles.

### 8.6 What is hard to follow on a shared screen

- **Verified:** the camera frames the mean position of all ducks; nothing marks the ducks that would
  lose; the Chaos card is a text label; teams, pairs and the Wanted duck are not drawn; ranks 13–16 are
  missing from the canvas leaderboard.
- Zoom falls to 0.62 when the field spreads, which shrinks every duck and name tag exactly when gaps
  matter (inference: a video-call tile makes this worse).
- Item events last under two seconds and are explained by small callouts and a 17 px feed.
- The outcome that matters (who gets a Scar) depends on the Chaos card *and* on Shields under Luật rừng,
  and is only shown after the race.

### 8.7 Technical limits on creativity

| Limit | Evidence | Consequence |
|---|---|---|
| 1-D progress + lane | `sim/state.rs`, `track.rs` | No real obstacles, jumps, arenas or free 2-D movement without a new engine |
| Progress is monotone | `sim/step.rs` | Swaps and rewinds are new code paths; gate crossing (`previous_progress < gate.progress`), pickup and banana sweeps (`pickups/collect.rs`, `items/projectiles.rs`) assume forward motion and need defined behaviour when a duck moves back |
| `deny_unknown_fields` metas | `race-protocol/src/events.rs` | A field cannot be added to an existing event; new information needs a new event type |
| `ENGINE_BUILD_ID` hashes sources | `race-core/src/build_id.rs` | Any engine edit sends open live views to snapshot playback and needs a version bump, golden freeze and corpus re-pin |
| Compat-mode DB, no DDL | `CLAUDE.md` (Database) | No new tables or columns: awards and reports must be derived from stored events or fit existing JSON columns |
| Three playback modes | `components/racing/drivers` | A director cannot rely on knowing the future: snapshot mode has none, live WASM could compute it, recordings have all of it |
| Positions eased over 85 ms | `phaser-race-canvas.tsx` `update()` | A teleport renders as a fast glide unless the canvas handles the event explicitly |
| No canvas tests | section 7 | Camera and HUD logic can only be unit-tested if it is written as pure functions outside the scene |
| Mondays are frozen | `CLAUDE.md` (D28) | One release window a week, no hot fixes on race day |

### 8.8 What can be reused as is

The engine core, RNG streams, items and AI; the event stream and DTRK tracks; SSE live sync; the FX
bake pipeline; themes and crowd; `balance drama` as the acceptance test; `combat-encounters.ts` and
`post-race-stats.ts` as the base of a factual incident report; Chaos resolution (`resolve_chaos_rule`)
to compute a live danger zone from running ranks.

### 8.9 What deserves redesign

1. Camera and shot selection (section 3).
2. The in-canvas HUD: who is in danger, by how much, under this week's card.
3. Audio.
4. The finish and the reveal of the losers.
5. The post-race story: from statistics tables to a short narrative of what happened.
6. Exposure of the fairness machinery (commitment and verification) to the audience.

### 8.10 What makes it uniquely ours

- The race exists to pick losers, and the vocabulary for it ("bị làm dzịt", Sẹo, Khiên, Luật rừng).
- Colleagues as ducks and as the crowd; office-themed cosmetics (`head-office-headset`,
  `face-monday-face`, `aura-coffee-steam` in the canvas defaults).
- The ghost duck "Thomas" (`crates/race-core/src/meta.rs`), King of the Pond, "Đua lại".
- Vietnamese copy with developer humour, and an engineering standard for fairness that the audience,
  being engineers, can inspect.
