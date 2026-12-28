# ĐUA DZỊT 2027 — implementation roadmap

What shipped in the first cut (engine balance `S3.18`), what did not, and what should come next. Status of
each shipped item with its evidence is in `13-release-readiness.md`.

## Shipped in S3.18

| # | Item | Where |
|---|---|---|
| 1 | Six new river events, ten in total | `crates/race-core/src/sim/river.rs` |
| 2 | Targets named with the warning (`MARK`) | same, `mark_event` |
| 3 | `RIVER_EVENT_BEAT` on the wire | `crates/race-protocol/src/events.rs` |
| 4 | Seeded duck order: no roster-slot bias | `sim/create.rs`, `sim::duck_order_cmp` |
| 5 | Art, FX, banner, copy and rules text for the six events | `components/racing/river-events/`, `scripts/race-fx/river-art-2027.ts` |
| 6 | Danger zone and race director camera | `src/race/danger-zone.ts`, `components/racing/race-director*.ts` |
| 7 | Biên bản sự cố and awards | `src/race/race-stories.ts`, `components/racing/incident-report-panel.tsx` |
| 8 | `race-cli balance fairness`, per-event tables in `balance drama` | `crates/race-cli/src` |

## Not shipped, on purpose

| Idea | Why not now | What it needs |
|---|---|---|
| Anti-repetition of events across weeks | the schedule comes from the race seed alone; a history-aware schedule needs either a stored "recent kinds" list or a commitment scheme that includes it | owned-mode schema migration (plan Phase 9), a rule the players can read |
| "Featured event" week (one kind guaranteed) | a host-chosen event is a host-chosen input to the result; it must be recorded in the race config and shown before the race | config field + admin UI + rules text |
| Split paths, waterfalls, a physical obstacle course | the engine is 1-D progress plus a lateral offset; the top-scoring concept (`03-concept-exploration.md`) is a separate, larger project | a physics prototype that proves native/WASM determinism first |
| Engineering-themed auto abilities (Git Revert, Force Push …) | loadout items are a Season system with an economy; adding items mid-season changes its balance | next season's item review |
| Duck personalities | cosmetic animation only; cut for time | avatar rig hooks in the canvas |
| Rare visual encounters and easter eggs | cut for time; must be seeded by the race id and purely visual | 2–3 sheets, a table of odds |
| Instant replay of the decisive moment | the canvas can seek a stored track, but an in-race replay delays the result | post-race button on the incident report ("xem lại pha này") |
| Vietnamese commentary audio | needs recorded or generated voice with a licence; text lines exist | audio budget and a mute-by-default decision |
| Public "verify this race" page | the seed commitment and config are stored; a page that re-runs the WASM engine and compares digests is cheap | one SPA page; only for races of the current engine build |

## Suggested order for the next cuts

1. **Replay the decisive moment** from the incident report (small, high value: "REPLAY LẠI ĐOẠN ĐÓ COI").
2. **Rare encounters** (visual only): something to spot once a month.
3. **Verify page**: turns the fairness story into something anybody can click.
4. **Anti-repetition**, together with the first owned-mode migration.
5. Two more mid-race events per quarter, each through the checklist in `08-technical-architecture.md`
   ("Adding an event later"). Candidates from the brief that fit the 1-D engine: BLACKOUT (visual only),
   GIANT DUCK (one duck blocks a lane band), ZERO GRAVITY (collisions off, lateral drift), TSUNAMI (a
   stronger, rarer flood).

## Release steps

See `13-release-readiness.md`. In short: local commit on Monday, push on Tuesday (a push to `main` is a
release), back up the DB, deploy through Dokploy, run a TEST race on production before the next Monday.
