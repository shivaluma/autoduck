# ĐUA DZỊT 2027 — decision log

Decisions taken without asking, with the evidence that settled each. Numbers are from `race-cli balance drama`
and `race-cli balance fairness` on 8-duck lobbies unless noted; raw output is in `artifacts/balance-s3-18/`.

| # | Decision | Alternatives | Why |
|---|---|---|---|
| D1 | Keep the river race; add events, mechanics and show | A physics obstacle course scored higher on the weighted matrix (4.10 against 3.75, `03-concept-exploration.md`) | The owner narrowed the brief to "the same game, new events"; the first race of 2027 is days away; the seeded engine, stored replays and audit trail already exist and a physics engine would have to earn determinism across native and WASM from zero |
| D2 | Outcome architecture stays a seeded deterministic simulation | Emergent physics; pick the losers first and animate; hybrid | Same input, same result on server and browser; a stored race replays from its recorded track; nothing is chosen first, so nothing has to be explained away |
| D3 | Ten river event kinds; the four that move a duck a long way at once (Ticket P0, Quacken, UFO, Rollback) only mid-race | All kinds in both slots | A late hit of 0.7 s with 10 % of the race left is a verdict, not a twist. Late kinds only scale speed |
| D4 | One new event type, `RIVER_EVENT_BEAT`, for everything that happens inside an event | A new event type per kind; widening the three existing events | The three S3.17 events are `deny_unknown_fields`: old stored races must keep parsing. One beat type keeps the vocabulary small for the canvas, the incident report and the audio |
| D5 | Targets are named when the event is announced (`MARK` beat) | Pick them when the event starts | Suspense, not surprise, is what keeps people watching (Ely, Frankel, Kamenica; `01-research-and-references.md`). 2.5 s of "it is coming for Kiên" is the point of the event |
| D6 | Every hit is worth about 0.7 s: Quacken × 1.5 / × 0.55 for 1.5 s, ticket penalty × 0.4 for 1.5 s | First tuning: × 1.9 / × 0.35, penalty × 0.25 for 2.0 s | The first tuning settled the race in the middle: a flung duck won 43 % of races, a slammed duck or the last ticket holder finished in the bottom two 54–61 % (chance 25 %). Now 30 %, 46 % and 44 %: a real blow, still open |
| D7 | UFO swaps a duck with the one a quarter of the field away (2 places of 8), one pair below 10 ducks | Random pairs, two pairs from 8 | With random pairs an abducted duck won 30 % and finished last 28 % of the time: the field is only 2.2 s long, so a swap across it decides the race. Now 24 % / 22 % |
| D8 | Mother Duck is a safety car: order kept, gaps halved | The contract's first version: every duck at one pace, gaps frozen | Frozen gaps in the final stretch made the leader at 75 % win 56 % of races. The safety car gives 28 % and the lowest "last stays last" of any late event (12.2 %). A quarter-gap version inverted the order (correlation −0.18): too much |
| D9 | Late weights: flood 20, whirlpool 20, crocodile 17, Mother Duck 15, gust 15, bread rain 13 | Equal weights | Flood and whirlpool open the front, crocodile and Mother Duck open the back (the losers matter most), gust and bread rain do least |
| D10 | Rollback rewinds positions only (3 s over 1 s), skips collisions, keeps items spent | Instant restore; full state rewind | A visible rewind is the joke; restoring item state would mean snapshotting the whole simulation. It is rare (3 % of races) by design |
| D11 | A moved duck touches nothing in between; a rocket whose target was carried behind it expires; a boost gate swum again boosts again | Per-duck gate ledger | Peer design review (RE-01, RE-08). The gate rule is the simple one to explain: the gate is part of the river |
| D12 | **The order of the ducks in the simulation is drawn from the seed** | Keep the id order of S3.17 | S3.17 in production is measurably unfair by roster slot: lowest id in the bottom two 27.7 %, highest 22.1 % (6000 races, p < 0.001). Cause: ties broken by "the first duck in the list", and the list was sorted by id. See `09-fairness-and-randomness.md` |
| D13 | The danger zone is a race-position indicator, quiet early and loud from the final-stretch warning | Mark the endangered ducks from the start | At half-way the running order says almost nothing about the result (correlation 0.08). Naming "losers" then would be noise, and Shields are applied after the race |
| D14 | Nothing on screen reads the result before it happens | Slow motion and camera moves placed from the final ranks | Live playback cannot know the result; and a camera that knows would leak it |
| D15 | Incident report and awards are derived in the browser from the recorded events and track | Generate on the server and store | No schema change (the server runs in compat mode, no DDL), and every line can be traced to a recorded event |
| D16 | No anti-repetition across weeks yet | A table of recently used kinds | Needs a schema change or a seed that depends on history; both wait for owned-mode migrations. With ten kinds the chance of the same pair two weeks running is under 2 % |
| D17 | No push on Monday 2026-12-28 | Push when green | Repository rule D28: a push to `main` is a production release and Monday is race day |
| D18 | The "no event in the last tenth" promise was removed, not enforced | Add a progress guard to the scheduler | The late event starts 2.5 s after it is announced, at 83.4 % on average and 89.8 % at most in 8000 races. A guard would change engine output for a rule nobody watching can perceive; the docs now state what is measured |
| D19 | Exact finish-time ties stay broken by player id | Break them by the seeded order too | Finish times are interpolated inside the tick, so a tie needs two identical 64-bit values; the stored standings of old races depend on this rule |
| D20 | The view never trusts the stream: unknown kinds and beats are ignored, beats are idempotent, a seek resets every transient | Assume the server and the client are the same version | A browser tab can be older than the server (a deploy during the week) and a reconnect can repeat or skip events (peer review RACE-01…06) |
| D21 | The incident report says nothing about "entering the losing group" under group cards | Evaluate the card on every sample | Under DUO and CONSTRUCTORS the losing group depends on the whole standings at that moment; a sentence built from the final losers would be invented (RACE-08) |
| D22 | Frame rate is reported as a comparison with S3.17, not as an absolute | Quote the headless numbers as the product's frame rate | The only machine was busy and the browser headless; the comparison is valid under those conditions, the absolute is not |
| D23 | Shield rules are proposed, not shipped; three seed and secrecy leaks that need no rule change are closed | Ship slots and the cooldown now | They change who gets a Scar in the middle of a season and five choices belong to the owner (`16-shield-mechanics.md`) |
| D24 | Two Shield slots per race, fixed; the four open choices of `16` §9 decided (supersedes D23) | A quarter of the lobby; waiting for the next season | The owner fixed 2 and delegated the rest on 2026-12-28. The season has 4 weeks and 4 Shields left, so every Shield can still be used under the new rules |
| D25 | The start draws the race seed; the week's seed only decides loadouts and slots and lives as long as the week | Keep one seed from the lock; throw the week's seed away at `unlock` | A result that does not exist cannot leak. A week seed that survives `unlock` cannot be redrawn by locking again. `reseed-week` had no job left and was removed |
| D26 | A DB error after the finish leaves the race in `FINISHED` for crash recovery | Mark it failed and reopen the week, as before | Everybody has seen the result; running the week again would be a second draw |
| D27 | The host page says nothing about Shield requests, not even how many | Show a count | The host races too, and needs nothing from that number |

## Rejected ideas

- **Hidden rubber-banding or result-first animation.** Reads as rigging the moment somebody notices.
- **A 3D rewrite.** The minute is short, the names must stay readable on a shared Teams screen, and the one
  cost the profile shows (2D draw batching, `12-performance-benchmarks.md`) is not something a 3D scene
  would lower.
- **Per-player personalities that change speed.** Cosmetic only, or not at all: an undocumented modifier is
  exactly what the fairness section forbids.
- **More than two events per race.** The race is under a minute; two announced events fill it without turning
  the river into a slot machine.
