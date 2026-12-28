# ĐUA DZỊT 2027 — technical architecture

The 2027 edition adds to the existing architecture; it replaces nothing. This page says where each new piece
lives and why it was put there. The architecture itself is described in `CLAUDE.md` and `docs/rewrite/`.

## Stack decision

| Option | Verdict |
|---|---|
| Keep Rust engine (native + WASM) + Phaser canvas | **chosen**: deterministic on both sides already, 42 pinned digests, stored replay tracks, golden-version discipline |
| Physics engine (Rapier, Matter, Planck) for an obstacle course | rejected for 2027: cross-platform float determinism would have to be proven from zero, and every stored race format would change |
| Three.js / Babylon 3D | rejected: no measured need; names must stay readable on a shared screen |
| WebGPU | rejected: the canvas is far from its budget on WebGL |

## Where the new pieces live

```
crates/race-protocol/src/events.rs    RiverEventKind (10 kinds), RiverBeat, RiverEventBeatMeta, EventKind::RiverEventBeat
crates/race-protocol/src/versions.rs  RACE_BALANCE_VERSION = "S3.18"
crates/race-core/src/sim/river.rs     schedule, the ten events, MARK at the warning, position history for the rollback
crates/race-core/src/sim/create.rs    seeded duck order (stream "duck-order")
crates/race-core/src/sim/mod.rs       duck_order_cmp: the one tie-break used by items, pickups, collisions
crates/race-core/src/sim/step.rs      river hooks in the tick: steering target, speed multiplier, rocket expiry, collisions off while rewinding
crates/race-cli/src/drama.rs          balance drama: how open the race stays, per event kind
crates/race-cli/src/fairness.rs       balance fairness: identical ducks, per-slot statistics
components/racing/river-events/       one file per new event (Phaser), stage.ts shared helpers, simulator.ts (dev page only)
components/racing/river-event-fx.ts   routes WARNING / STARTED / BEAT / ENDED to the event files
components/racing/race-director*.ts   camera decisions (pure) and their Phaser view
src/race/danger-zone.ts               who is under the card's cut line right now (pure)
src/race/race-stories.ts              incident reports and awards from the recorded race (pure)
components/racing/incident-report-panel.tsx   the post-race panel
```

## Engine

### One tick with the river in it

1. `tick_river`: move the event state machines (Pending → Warning → Active → Done). At Pending → Warning the
   event picks and announces its targets (`MARK`). While active, `run_event` does the per-tick work: pass the
   ticket, swap the UFO pairs, rewind, advance Mother Duck's anchor, re-evaluate the crocodile's target.
2. If ducks were moved (swap, rewind), rockets whose target is now behind them expire.
3. Per duck: steering target (magnet, then the river's formation or ticket chase overrides it), speed =
   base × items × `river_speed_multiplier`.
4. Collisions, except while the rollback is rewinding.
5. Ranks, finish detection, recorder.

### State added

`RiverEvent` carries only what its kind needs: `marked`, `tickets`, `pairs`, `multipliers`, a private seeded
`draws`/`order`, Mother Duck's `anchor`/`pace`/`columns`. `RiverState.history` is a ring of 181 ticks of
progress and lateral offset per duck, **allocated only when the race rolled a rollback** and written only
while that event is pending or warning. The river allocates only on the ticks where an event changes state
(announce, start, a beat), never in the steady tick.

### Determinism

- All draws come from the race seed: stream `river-events` for the schedule and the per-event draws,
  `duck-order` for the duck order. No wall clock, no OS randomness, `libm` only (clippy `disallowed_*`).
- The `ts-compat` feature still reproduces the TS engine bit for bit: the duck-order shuffle and the new
  tie-break are compiled out under it (`crate::TS_COMPAT`), and its test suite passes unchanged.
- Engine output changed, so the balance version moved to `S3.18`, a new golden entry was frozen and the 42
  default pinned digests re-pinned. `ENGINE_BUILD_ID` changed: a browser holding the old WASM falls back to
  server snapshots until it reloads, by design.

### Wire compatibility

Old races are untouched: the three S3.17 river events keep their exact shape, new kinds are new enum values,
and everything new travels in one new event type, `RIVER_EVENT_BEAT { kind, slot, beat, value }`. Stored
races replay from their DTRK/1 tracks and never run the new engine. DTRK stores absolute progress per tick,
so a swap or a rewind needs no format change.

## Browser

- The canvas plays either a WASM prediction (when `hello.engineBuildId` matches) or server snapshots; both
  feed the same event stream, so the event FX, the director and the danger zone do not care which.
- `race-director.ts`, `danger-zone.ts` and `race-stories.ts` are **pure functions of the stream and the
  current snapshot**, tested without Phaser. The Phaser side only draws what they return.
- React never owns the frame loop (unchanged rule): the post-race panel is the only new React surface.
- New art is 13 sprite sheets and 6 icons baked by `pnpm race:fx`; `public/race-fx/sheets` grew from 3.9 MB
  to 5.7 MB, loaded with the rest of the race FX before the countdown.

## Server and data

No server logic changed besides the version constant, and **no schema change**: the server stays in compat
mode. The incident report is computed in the browser from the race's stored events, so nothing new is
persisted and an old race simply shows a shorter report.

## Adding an event later

1. Add the kind to `RiverEventKind`, a weight in `MID_WEIGHTS` / `LATE_WEIGHTS`, its constants, and its arm in
   `start_event` / `run_event` / `river_speed_multiplier` (and `mark_event` if it picks victims).
2. Add a test in `crates/race-core/tests/river_events.rs`; run `balance drama` and `balance fairness`.
3. Bump `RACE_BALANCE_VERSION`, `race-cli golden freeze`, `race-cli corpus pin`, rebuild WASM, `pnpm codegen:engine`.
4. Draw it (`scripts/race-fx`), add a file under `components/racing/river-events/`, copy in
   `river-event-copy.ts`, a rules line, story lines in `race-stories.ts`.
