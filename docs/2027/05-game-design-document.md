# ĐUA DZỊT 2027 — game design document

The 2027 edition in one page. Exact rules and numbers: `06-race-mechanics.md` (contract) and
`crates/race-core/src/sim/river.rs` (`river_balance`). Measured behaviour: `docs/balance/S3.18.md`.

## What stays

| System | State in 2027 |
|---|---|
| Weekly official race, started by the host from `/admin/season-3` | unchanged |
| Nobody has to log in; default loadouts; Shields set on the player page | unchanged |
| Chaos cards decide the losers from the raw standings (NORMAL: the last two) | unchanged |
| Season meta: Scars, Luật rừng, QP, predictions, cosmetics | unchanged |
| Shields | at most 2 per race, one race of rest after using one (`16-shield-mechanics.md`) |
| Items, pickups, hazards, auto-use AI | unchanged rules; ties no longer go against the lowest player id |
| Race length | about 57 s (unchanged) |
| Replays | stored tracks; old races never re-simulate |

## What is new

### 1. Six river events (ten in total)

Each race still has two announced events, one mid-race and one in the final stretch.

| Event | Idea | Mechanic it adds to the engine |
|---|---|---|
| CÁ SẤU SĂN MỒI | whoever is last gets chased, so last place keeps changing hands | a multiplier that follows the live rank |
| VỊT MẸ ĐIỂM DANH | safety car: the pack closes up in two columns, then sprints | formation: a place in a line for every duck, steering |
| TICKET P0 | hot potato with a fuse: touch somebody to reassign it | an object that passes between ducks on contact, steering |
| THỦY QUÁI QUẮC-KEN | a third of the field is grabbed: flung or slammed | seeded victims with a seeded fate |
| ĐĨA BAY | two ducks swap places | relocation |
| ROLLBACK PRODUCTION | the river rewinds three seconds | position history and playback |

Targets of the Quacken, the UFO and the ticket are **named with the warning**, 2.5 s before anything happens.

### 2. Danger zone and race director

The screen marks the ducks that would lose under this week's card if the race ended now, quietly in the first
half and loudly from the final-stretch warning. The camera follows the fight at the cut line in the final
stretch instead of the leader, frames the ducks an event has marked, and pulls back for the events.

### 3. Biên bản sự cố and awards

After the race: one incident report per duck that took a Scar (victim, suspect, evidence, timeline,
conclusion) and up to six awards ("Pha tự huỷ của tuần", "Thoát chết trong gang tấc", "Reassign thần tốc" …),
all derived from the recorded events. A button copies the report as text for Teams.

### 4. A fairer simulation

The order of the ducks inside the simulation is drawn from the seed. Until S3.17 it was the order of the
player ids, which made the same people the default target every week (`09-fairness-and-randomness.md`).

## Design rules

1. **Announce, then act.** No event without a warning; no victim without a name on screen first.
2. **A hit is a blow, not a sentence.** Every hit is sized so that its victim still escapes more often than
   not (bottom-two chance about 45 % against 25 % for everybody).
3. **Wild in the middle, tight at the end.** Events that move a duck far only happen mid-race; the final
   stretch only closes gaps.
4. **The same rule for every duck.** Picks come from the seed over duck slots and the running order.
5. **The screen never knows more than the race.** No effect is derived from the result before it happens.
6. **Ignorable.** Somebody who never opens the site misses nothing and loses nothing.

## How much variety a year holds

Mid-race: 10 kinds by weight; final stretch: 6 kinds, never the same as the mid-race one: 54 ordered pairs.
On top: 7 Chaos cards, the river theme, pickups and hazards placed by seed, and the loadouts.

| Kind | Chance to see it in a given race |
|---|---|
| each S3.17 kind | 24–30 % |
| CÁ SẤU SĂN MỒI | 27 % |
| VỊT MẸ ĐIỂM DANH | 22 % |
| TICKET P0 | 12 % |
| THỦY QUÁI QUẮC-KEN | 10 % |
| ĐĨA BAY | 7 % |
| ROLLBACK PRODUCTION | 3 % (about once or twice a year: an event people will talk about) |

(Mid weight plus the late share of races whose mid event is another kind; measured shares are in
`docs/balance/S3.18.md`.)

## Not in this edition

Anti-repetition across weeks, a "featured event" week, rare cosmetic encounters, a public seed-verification
page: listed with reasons in `10-implementation-roadmap.md`.
