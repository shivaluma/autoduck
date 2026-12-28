# ĐUA DZỊT 2027 — progress log

Working state for whoever resumes this (a person or an agent). Updated 2026-12-29 (ICT), after the
release.

## Scope

Owner brief, narrowed on 2026-12-28: the 2027 edition is **the same river race** with new events, new
mechanics and a better show. No new game, no new stack. Engine balance version `S3.18`.

Follow-up asked the same day: a new way to use Shields (cap per race, no back-to-back use, no way to know the
result before the race). The owner fixed 2 slots and delegated the rest; built: `16-shield-mechanics.md`.

## Hard rules

- **No push to `main` on a Monday** (every push is a production release, the weekly race runs on Mondays).
  Push and deploy on Tuesday or later, DB backup first (`autoduck backup --force`), deploy through the Dokploy MCP. Steps: `13-release-readiness.md` §3.
- No production data was read or written. Everything ran on a scratch DB outside the repo.
- pnpm only; cargo with `env SQLX_OFFLINE=true`; never `--workspace --all-features` for the server.
- Browser runs and heavy cargo or simulation jobs must not run at the same time on a laptop: page loads time
  out and frame times mean nothing.

## Done

| Area | Where | Evidence |
|---|---|---|
| Audit, research, insights, concepts | `00`–`03` | research agent, 175 URLs |
| Direction, design, mechanics contract | `04`–`06` | `06` matches the engine (peer verify) |
| Engine S3.18: six river events, `RIVER_EVENT_BEAT`, seeded duck order | `crates/race-core/src/sim`, `crates/race-protocol/src/events.rs` | `13` §2 |
| Fairness tool and results | `crates/race-cli/src/fairness.rs`, `09`, `artifacts/balance-s3-18/` | 100 000 races and more |
| Event shows, race director, danger zone, incident report | `components/racing`, `src/race` | 146 web tests, rendered runs (`11`) |
| Balance write-up | `docs/balance/S3.18.md` | `balance drama` 8000, `balance mixed` 2000 |
| Performance | `12` | comparison with S3.17 only |
| Peer reviews (engine, engine verify, browser) | `11` §4 | every accepted finding fixed |
| Shield research and three leak fixes | `16`, `crates/server` | season model, peer design review, peer review of the diff |
| Shield slots, rest, race seed drawn at the start | `season3/shield_slots.rs`, `live/start.rs`, `live/race.rs`, player, host, race and rules pages | 263 server tests, 146 web tests, a rendered week on a scratch DB, peer review and verify |
| Release notes and steps | `13` | live since 2026-12-29 (`d2605f1`) |

Engine build id of the final engine: `62fed3b3ad6bcd38672cdb303a907c9053640af82363ffabbb917096a1fd5d4e`
(native and WASM).

## Open

1. Done 2026-12-29: push and deploy. Left of `13` §3: one lab race, and step 7 before Monday 2027-01-04.
2. **Watch one TEST race on the host's real setup** with Teams sharing the window: `13` §3 step 7. Frame rate
   there is the one thing not measured.
3. Tell the players about the Shield rules before the first week that uses them (text in `16` §1).
4. Listen to the new sound cue against the music.
5. After four official weeks: `race-cli balance mixed` again (SPEED builds drifted down slightly) and ask the
   team which events they would drop.

## Ideas kept for later (not built)

Cross-week anti-repetition of event kinds (needs a schema change), a waterfall or split-path track segment,
Vietnamese commentary lines read out, per-duck personalities as pure animation, an instant replay of the
deciding moment after the verdict. Reasons and sources: `02-design-insights.md`, `03-concept-exploration.md`,
`10-implementation-roadmap.md`.

## How to reproduce the checks

```fish
env SQLX_OFFLINE=true cargo test --workspace
env SQLX_OFFLINE=true cargo test -p race-core --features ts-compat
cargo run -p race-cli --release -- golden check
cargo run -p race-cli --release -- balance drama --races 8000
cargo run -p race-cli --release -- balance fairness --races 100000            # about 45 min on a laptop
cargo run -p race-cli --release -- balance fairness --races 100000 --offset 100000   # an independent sample
cargo run -p race-cli --release -- balance fairness --races 1200000 --mid ROLLBACK --offset 300000
pnpm build && node scripts/ci/wasm-determinism.mjs && pnpm test && pnpm lint && pnpm check:bundle
```

Lab seeds for an 8-duck lobby at `/dev/race-lab` (the byte repeated 32 times): `03` Ticket P0, `0c` Quacken,
`1a` UFO, `1d` Rollback, `0a` Mother Duck, `5c` Crocodile.

Local server for end-to-end runs: a scratch DB from `crates/server/migrations/0001_baseline.sql` + `autoduck
seed`, then `env AUTODUCK_ENV=dev DATABASE_URL=file:<scratch>.db AUTODUCK_ALLOW_EMPTY_DB=1 RACE_SECRET_KEY=<any>
PORT=3900 autoduck serve`, and `POST /api/admin/season3 {"action":"start-race","weekId":1,"test":true}`.
