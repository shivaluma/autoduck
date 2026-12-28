# Fairness and randomness

The race decides who pays that week, so this is the part that has to be right. Short version:

- The outcome comes from a **seeded deterministic simulation** (unchanged architecture). Nothing picks the
  losers first and animates afterwards, and nothing in the 2027 work bends a result for drama.
- Measuring it properly for the first time showed that **S3.17, the engine in production until now, was not
  fair across the roster**: the duck with the lowest player id finished in the bottom two in 27.7 % of races,
  the highest in 22.1 % (expected 25 %). S3.18 removes the cause. Over 200 000 simulated races of identical
  ducks no roster slot is measurably better or worse than another (section 4).
- The tool that found it is in the repo: `race-cli balance fairness`. Run it for every engine change.

## 1. How the outcome is produced

Four ways to produce the result were compared.

| | Option | For | Against |
|---|---|---|---|
| A | Free physics (a general physics engine, result = whatever happens) | looks the most "honest" | browser and server floats differ, so no replay, no audit, no server authority; bias is hard to measure |
| **B** | **Seeded deterministic simulation: one seed and one config give one race, on the server and in every browser** | auditable (re-run it), replayable, measurable (run it 100 000 times), the show is the real cause of the result | every rule of the simulation has to be symmetric, and that has to be checked (this document) |
| C | Draw the two losers first, then stage a race that ends that way | trivially fair | the race is theatre: an overtake means nothing, and the rules would have to say so |
| D | Hybrid: simulate, then correct the outcome towards a fair draw | fair on paper | the correction is exactly the hidden hand people suspect |

**B stays.** It is what the product already does, it is the only option where what people watch is what
decides, and its one weakness, symmetry, can be measured. C and D were rejected because they turn the race
into decoration, A because it cannot be replayed or audited.

What makes B checkable in this codebase:

- The official seed is drawn by the start itself: before that the result does not exist. In the same
  transaction the server writes the resolved config (seed included) and `seedCommit = sha256(config)`, before the countdown; the race runs
  from that row, and seed and config become public only once the race is running. A refresh, a second tab or a lost connection cannot
  produce another result: the browser only predicts or plays what the server runs.
- The result digest, the event stream and a replay track are stored at resolve. Old races are replayed from
  the stored track, never re-simulated, so an engine change cannot alter history.
- Engine output is pinned: 42 digests re-checked in CI natively and in the shipped WASM, and a frozen golden
  entry per balance version (`race-cli golden check`).
- All randomness comes from named streams of the seed. No wall clock, no OS randomness (enforced by clippy).

## 2. What "fair" means here and how it is measured

Fair = **with identical ducks, every position in the roster has the same chance of every finishing place**.
Loadouts, temperaments and Chaos cards are legitimate differences and are measured separately
(`race-cli balance mixed`, `docs/balance/S3.18.md`); a Shield is applied after the race by the Season rules.

`race-cli balance fairness --races N [--players P] [--offset K]` runs N races that differ only by the seed.
Every duck has the same loadout and config; the only thing that tells them apart is their **slot**, the
position of their player id in the sorted roster. It reports, per slot: wins, last places, bottom-two
finishes, mean rank; which pair lost; the same per river event; and how often each slot was the one a
targeting event picked. Each table has a chi-square test against equal odds, corrected for drawing several
ducks from one race without replacement.

## 3. The S3.17 bias

6000 races of 8 identical ducks on S3.17 (git `09f059e` plus the fairness tool, built in a separate worktree;
raw output `artifacts/balance-s3-17/fairness-8-ducks.md`, the patch next to it):

| | lowest id (slot 1) | highest id (slot 8) | expected |
|---|---|---|---|
| finished in the bottom two | **27.7 %** | **22.1 %** | 25 % |

Chi-square p < 0.001. In an 8-duck lobby the player at the top of the id order was about 25 % more likely to
be a loser than the one at the bottom, every week, for as long as S3.17 ran.

**Cause.** The simulation kept its ducks sorted by player id, and many small decisions were settled by "the
first duck in the list" or by comparing ids: which of two equally good targets an item picks, which duck a
banana hits when several touch it in the same tick, who is pushed which way when two ducks are level, who
ranks ahead on equal progress. Each is tiny; together they always leaned the same way. Wild bananas hit
slot 1 about twice as often as slot 8.

**Fix (S3.18).**

1. The order of the ducks inside the simulation is drawn from the seed (stream `duck-order`, Fisher–Yates) in
   `sim/create.rs`. A tie that goes to "the first duck" now goes to a different person every race.
2. Tie-breaks that compared player ids compare positions in that order instead (`sim::duck_order_cmp`):
   item targeting, projectiles, pickups and hazards, collisions, the auto-use director, live ranks.
3. Tests that assumed `ducks[0]` is the lowest id look the duck up by id.

Left on player ids, deliberately: an **exact** tie on finish time (`sim/result.rs`). Finish times are
interpolated inside the tick, so this needs two ducks with the same 64-bit float; it is kept because the
stored standings of old races depend on it. Event emission order and object ids (pickups, items) also still
sort by id; they decide nothing between ducks.

The old engine paths (`ts-compat`) are untouched: their digests against the TypeScript oracle are unchanged.

## 4. Results on S3.18

Raw output: `artifacts/balance-s3-18/fairness-*.md` (engine build `62fed3b3ad6b`).

### 8 ducks, 100 000 races

| Slot | wins % | last % | bottom two % | mean final rank |
|---|---|---|---|---|
| 1 | 12.34 | 12.61 | 25.05 | 4.512 |
| 2 | 12.52 | 12.57 | 25.01 | 4.501 |
| 3 | 12.41 | 12.21 | 24.73 | 4.493 |
| 4 | 12.41 | 12.71 | 25.17 | 4.507 |
| 5 | 12.52 | 12.53 | 25.03 | 4.497 |
| 6 | 12.63 | 12.33 | 24.77 | 4.485 |
| 7 | 12.69 | 12.36 | 24.90 | 4.488 |
| 8 | 12.48 | 12.68 | 25.34 | 4.517 |

Expected: 12.5 % / 12.5 % / 25 %. The 95 % interval of one slot's bottom-two share at this sample size is
± 0.27 points; every slot is inside 25 % ± 0.34.

| Test against equal odds | range over slots | chi-square (df) | p |
|---|---|---|---|
| wins by slot | 12.34–12.69 % | 7.41 (7) | 0.387 |
| last place by slot | 12.21–12.71 % | 18.10 (7) | 0.012 |
| bottom two by slot | 24.73–25.34 % | 13.27 (7) | 0.065 |
| which pair loses (28 pairs) | 3430–3732 races each (3571 expected) | 37.80 (27) | 0.081 |

A second, independent 100 000 races (`--offset 100000`, other seeds) to see whether the low values above
are a pattern:

| Test against equal odds | first 100 000 | second 100 000 |
|---|---|---|
| wins by slot | 12.34–12.69 %, p = 0.387 | 12.41–12.62 %, p = 0.884 |
| last place by slot | 12.21–12.71 %, p = 0.012 | 12.39–12.61 %, p = 0.867 |
| bottom two by slot | 24.73–25.34 %, p = 0.065 | 24.84–25.23 %, p = 0.572 |
| which pair loses | p = 0.081 | 3461–3676 races each, p = 0.452 |

They are not. The slots that stood out in the first sample (3 low, 4 and 8 high in last places) are
unremarkable in the second (slot 3: 12.48 %, slot 4: 12.41 %, slot 8: 12.54 %). Over the 200 000 races
together every slot's bottom-two share is between 24.87 % and 25.10 %.

### Per event

In the first 100 000 races, bottom-two by slot was tested inside each of the 16 event/position groups (10
mid-race, 6 final-stretch) and for the five ways an event picks a duck (Quacken grabbed, Quacken slammed,
first Ticket holder, Ticket holder at the blow, UFO abducted). Of those 21 tests, 18 have p > 0.05; the
three at or below it are mid-race Rollback (3025 races, p = 0.021), UFO abducted (p = 0.033) and final-stretch
Whirlpool (p = 0.050). With 21 tests about one such value is expected by chance.
The same three tests in the second 100 000 races: mid-race Rollback p = 0.220, UFO abducted p = 0.632,
final-stretch Whirlpool p = 0.865; the lowest of the 21 there is 0.074 (Ticket holder at the blow). None
repeats.

Rollback is the rarest event (3 % of races) and the only one that moves every duck, so it got a run of its
own: `--mid ROLLBACK` over 1 200 000 further seeds gives 35 946 races with a mid-race Rollback. Bottom two
by slot 24.63–25.30 %, p = 0.342; wins p = 0.365; last place p = 0.264; pairs p = 0.633
(`fairness-8-ducks-rollback-only.md`).

### Other lobby sizes

| Ducks | Races | wins by slot (p) | last by slot (p) | bottom two by slot (p) | which pair loses (p) | Race length, median (range) |
|---|---|---|---|---|---|---|
| 5 | 30 000 | 0.920 | 0.181 | 39.24–40.51 %, expected 40 (0.054) | 0.162 | 56.4 s (54.6–62.2) |
| 12 | 20 000 | 7.88–8.68 % (0.327) | 0.574 | 16.10–17.32 %, expected 16.67 (0.071) | 0.011 | 58.4 s (56.2–64.2) |
| 16 | 10 000 | 5.86–7.00 % (0.088) | 0.376 | 11.78–13.23 %, expected 12.5 (0.416) | 0.618 | 59.6 s (57.6–65.2) |

No slot test is below 0.05. The one low value is the pair test at 12 ducks (66 pairs, 245–362 races each
against 303 expected, p = 0.011), with 20 000 races and no matching signal in the slot tests of the same
run or in the pair tests of the other sizes. It is reported, not explained: a larger 12-duck run is the
way to settle it (`--players 12 --races 100000`, about an hour).

Per event at these sizes (21 tests each): the lowest values are 0.069 (5 ducks, mid-race Rollback), 0.060
(12 ducks, UFO and final-stretch Crocodile) and 0.023 (16 ducks, mid-race Gust, 1 of 21).

### Race length and validity

Across all runs: 0 races hit the tick limit, 0 results were anything but a full ranking of distinct ducks.
At 8 ducks the race lasts 57.1 s at the median (55.2–63.2 s).

## 5. How to read these numbers

- **What is established:** the S3.17 effect (5.6 points between the ends of the roster) is gone. An effect a
  tenth of that size would still be visible at this sample size: with 200 000 races a slot whose bottom-two
  share is off by 0.3 points is detected about nine times in ten.
- **What is not:** equality to the last decimal. A residual below about 0.2 points per slot cannot be told
  from noise with 200 000 races. For scale, 0.2 points is one extra loss per slot in 500 races, about ten
  years of Mondays.
- Several p-values in one report: more than twenty tests are printed, so one or two below 0.05 are expected
  when nothing is wrong. A pattern counts only if a second sample on other seeds repeats it; that is why the
  tool has `--offset`.
- The model is identical ducks under the NORMAL card. Cards that group or target ducks are applied by the
  Season rules on the raw standings; they were not slot-tested here.

## 6. Other fairness properties (unchanged, restated)

| Requirement | How it holds |
|---|---|
| Exactly two distinct losers under NORMAL | the engine returns a full ranking; the card takes the last two; other cards return their own loser list (`chaos.rs`), then Shields and Luật rừng are applied by the Season rules (`crates/server/src/season3/resolve.rs`) |
| Offline players are not penalised | no input is read during a race; a player who never opens the site gets the automatic loadout |
| No reaction advantage | nothing a viewer does reaches the engine; the view never feeds back (review criterion B) |
| Events do not know who a duck is | picks are draws from the seed over the seeded duck order or over current ranks |
| A retry cannot re-roll | a refresh, a second click or a lost connection changes nothing: one start claims the week and the race runs from its stored config. What the host can still do on purpose ("Đua lại") is public and examined in `16-shield-mechanics.md` |
| A result is recorded once | the race runs on the server from its stored config and resolve writes in one transaction; a race interrupted after the finish is resolved from its stored result at boot; one interrupted before the finish is marked failed and the next start is a new race |
| Invalid rosters fail before the start | `start-race` refuses fewer than 2 or more than 16 active ducks and a card that cannot resolve (409) |

Known limits, not changed by this work:

- Whoever operates the server could in principle choose a seed. The commit shows that the
  config was not changed after the countdown started; it does not prove how the seed was chosen.
- Loadouts are not equally strong (`balance mixed`: ATTACK builds win 14.0 % against 12.5 % expected in a
  mixed lobby). That is a balance question with its own process, not a slot bias.
