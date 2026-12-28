# ĐUA DZỊT 2027 — race mechanics contract (engine balance `S3.18`)

This is the shared contract between the engine (`crates/race-core/src/sim/river.rs`), the race canvas
(`components/racing`) and the post-race story code (`src/race`). Scope decision (owner brief, 2026-12-28):
**the 2027 edition is the same game, not a new one**: the river race, Chaos cards, Shields/Scars and loadouts
stay. What changes is what happens *during* the race and how it is shown.

## 1. River events: 4 kinds become 10

Unchanged from S3.17: every race rolls **two different events** from its seed (stream `river-events`), one for
the middle (announced when the leader is at 36–54 %) and one for the final stretch (74–84 %). Each is announced
2.5 s before it starts. Events never overlap. The rules are public and identical for every duck: nothing reads
a player's identity, loadout or history; every random pick comes from the race seed.

| Wire kind | Vietnamese name | Slot | Weight mid / late | Duration | What it does |
|---|---|---|---|---|---|
| `FLASH_FLOOD` | LŨ QUÉT | mid, late | 12 / 20 | 4.0 s | (S3.17) the further behind the leader, the faster |
| `WHIRLPOOL` | VỰC XOÁY | mid, late | 12 / 20 | 2.2 s | (S3.17) the top 3 when it opens are dragged back |
| `GUST` | GIÓ LỐC | mid, late | 12 / 15 | 3.0 s | (S3.17) every duck gets its own random push or headwind |
| `BREAD_RAIN` | MƯA BÁNH MÌ | mid, late | 12 / 13 | 3.0 s | (S3.17) the back half sprints |
| `CROCODILE` | CÁ SẤU SĂN MỒI | mid, late | 12 / 17 | 3.5 s | A crocodile chases the pack. **Whoever is last right now** panics and sprints (× 1.14), second-last × 1.07, recomputed every tick, so last place keeps changing hands |
| `MOTHER_DUCK` | VỊT MẸ ĐIỂM DANH | mid, late | 8 / 15 | 3.0 s | Mother Duck swims through and the pack falls in line behind her, two abreast (odd ranks left of centre, even ranks right). **She does not reorder anybody; the gaps shrink** towards half of what they were (items still hit, so a duck that is hit in the line can be passed): ducks ahead slow down, ducks behind catch up (between × 0.45 and × 1.7 of the pack's pace). When she leaves, everybody sprints from close range. The safety car of the river |
| `TICKET_P0` | TICKET P0 | mid | 12 / – | 6.0 s fuse + 1.5 s | A P0 ticket is assigned to one random duck (two when the lobby has 10+ ducks), named with the warning. The holder panics (× 1.10) and steers at the nearest duck; touching another duck **reassigns** the ticket (0.6 s cooldown, never straight back). When the SLA runs out the holder sits down to fix it: × 0.4 for 1.5 s |
| `QUACKEN` | THỦY QUÁI QUẮC-KEN | mid | 10 / – | 1.5 s | Tentacles grab about a third of the field (random ducks, at least 2), named with the warning. Each grabbed duck is either flung forward (× 1.5) or slammed down (× 0.55) for 1.5 s, 50/50 from the seed |
| `UFO` | ĐĨA BAY | mid | 7 / – | 1.8 s | A UFO abducts a random duck and the duck a quarter of the field away from it in the running order (2 places with 8 ducks; ahead or behind by the seed). One pair, two from 10 ducks, named with the warning. 1.4 s in, each pair **swaps places** (progress and lane); the last 0.4 s is the drop |
| `ROLLBACK` | ROLLBACK PRODUCTION | mid | 3 / – | 1.0 s | Production incident: the whole river rewinds. Every duck travels back along its own path to where it was 3.0 s before the event started. Items already used are not refunded; ducks pass through each other on the way back |

The shipped values are the constants in `sim::river::river_balance`; `docs/balance/S3.18.md` has the measured
result and why the first tuning (fling × 1.9, ticket penalty × 0.25 for 2 s, random UFO pairs, Mother Duck
freezing the gaps) was softened: each of those settled the race in the middle of it.

### Event stream

Existing events keep their exact shape (old stored races must still parse):

- `RIVER_EVENT_WARNING` `{ kind, slot, startTick, warningSeconds, durationSeconds }`
- `RIVER_EVENT_STARTED` `{ kind, slot, endTick, durationSeconds, effects: [{ playerId, multiplier }] }`.
  `effects` lists every duck whose speed multiplier is not 1 when the event starts:
  `CROCODILE` the two ducks at the back; `QUACKEN` the grabbed ducks (1.5 or 0.55); `TICKET_P0` the holder(s)
  (1.10); `MOTHER_DUCK`, `UFO`, `ROLLBACK` an empty list.
- `RIVER_EVENT_ENDED` `{ kind, slot }`

New in S3.18, one event type for things that happen inside an event:

- `RIVER_EVENT_BEAT` `{ kind, slot, beat, value }` with the race event's own `sourcePlayerId` /
  `targetPlayerId`:

| kind | beat | source | target | value | When |
|---|---|---|---|---|---|
| `QUACKEN`, `UFO`, `TICKET_P0` | `MARK` | the duck the event will take (UFO: duck A) | UFO: duck B | warning seconds (2.5) | **with the warning**, once per grabbed duck / pair / first holder: the screen can show who is in for it |
| `UFO` | `ABDUCT` | duck A | duck B | 0 | at the start, once per pair |
| `UFO` | `SWAP` | duck A | duck B | A's progress gain (B's progress − A's, before the swap; negative when A drops back) | the tick the pair swaps: 1.4 s after the start, 0.4 s (24 ticks) before `RIVER_EVENT_ENDED` |
| `TICKET_P0` | `ASSIGN` | holder | – | fuse seconds | at the start, once per ticket |
| `TICKET_P0` | `PASS` | old holder | new holder | fuse seconds left | each reassignment |
| `TICKET_P0` | `BLOW` | holder | – | penalty seconds | the fuse ran out |
| `CROCODILE` | `CHASE` | the duck now last | – | its multiplier | at the start and whenever last place changes |
| `QUACKEN` | `FLING` / `SLAM` | grabbed duck | – | its multiplier | at the start, once per grabbed duck |
| `ROLLBACK` | `REWIND` | – | – | seconds rewound (3.0) | at the start |

`TICKET_P0` timing: `RIVER_EVENT_STARTED.durationSeconds` is the fuse plus the penalty (7.5 s); `BLOW` arrives
when the fuse ends (6.0 s in), `RIVER_EVENT_ENDED` when the penalty ends.

### What a moved duck touches

The UFO's swap and the rollback move ducks without swimming. Nothing between the two places is crossed (no
pickup, hazard or banana in between is touched). A rocket whose target was carried behind it loses its lock
and expires. A duck that swims through a boost gate again after being moved back gets the boost again: the
gate is part of the river. A duck that has finished is never moved.

## 2. On screen (canvas only, no effect on the result)

- **Danger zone:** the ducks that would be the card's losers *if the race ended now* are marked, and the HUD
  names them. It is the race position under this week's Chaos card; Shields and Luật rừng are applied after
  the race, as before. Early in the race the order says little about the result (order correlation 0.08 at
  half-way), so the zone is a quiet line first and gets loud from the final-stretch warning on.
- **Race director camera:** frames the fight at the cut line (not the leader) in the final stretch, pulls
  back for river events, frames the ducks an event has marked during its warning. It only reads the present
  state: nothing on screen is derived from the result before it happens.
- **Biên bản sự cố** (incident report) and awards after the race, built only from the recorded event stream
  and standings: every line is something that happened.
- **Rare encounters:** purely visual surprises, seeded by the race id like the theme.

## 3. Fairness rules (unchanged from S3.17, restated)

1. No event reads who a duck is. Picks are draws from the race seed over duck slots or current ranks.
   Since S3.18 the order of the ducks inside the simulation is itself drawn from the seed: until S3.17 it was
   the order of the player ids, and every tie the item code broke by "the first duck" went against the same
   people every week (`docs/2027/09-fairness-and-randomness.md`).
2. Every event is announced on screen before it starts, with its rule.
3. The last event is announced when the leader crosses a point drawn between 74 % and 84 % and starts 2.5 s
   later, whatever the leader has covered by then: in 8000 measured races it started at 83.4 % on average and
   never after 89.8 %. That is a measurement, not a guard in the scheduler, and a long event (Mother Duck,
   3.0 s) can still be running when the leader passes 90 %. Final-stretch events only change speed: none of
   them swaps or rewinds positions.
4. The result is whatever the seeded simulation produces: nothing is chosen first and animated afterwards.
5. A stored race never changes: old races replay from their recorded tracks.
