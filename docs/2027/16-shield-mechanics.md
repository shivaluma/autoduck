# Shield mechanics: slots, one race of rest, no early result

Asked by the owner on 2026-12-28: a new way for players to use the Season Shield that (1) keeps one race
from having too many Shields, (2) keeps a player from shielding week after week, and (3) makes sure nobody
can know the result before the race and use that knowledge.

**Status: built.** The owner fixed the cap at 2 slots per race and left the other choices to the
implementation (section 9). The rules apply from the first week that is locked after the deploy.

Method: a read of the current code (every statement below has a file reference in section 10), a design
review by the Codex peer on a neutral brief, and a small season model (section 7).

## 1. The rules, as a player reads them

> Mỗi tuần có tối đa **2 suất Khiên**. Nhiều người đăng ký hơn thì ưu tiên ai dùng Khiên ít hơn trong mùa;
> bằng nhau thì bốc thăm.
> Có suất thì mất **1 Khiên** dù về đích ở đâu. Không có suất thì giữ nguyên Khiên.
> Vừa dùng Khiên xong thì **nghỉ Khiên ở lần đua kế tiếp**.

Luật rừng does not change.

## 2. How Shields worked before

- **Supply.** Only one source: 2 Scars are forged into 1 Shield at resolve. A season starts with 0. There
  is no limit on how many a player holds.
- **Use.** While the week is `open`, a player switches the Shield on or off freely (one row per player and
  week). It closes when the host locks the week. There is no deadline other than the lock.
- **Cost.** A Shield that was on is always burned, wherever its owner finished.
- **Effect.** Luật rừng: a shielded loser's Scar passes to the next unshielded duck from the bottom up, and
  is dropped when nobody is left.
- **Limits.** None: no cap per race, no cooldown, no rising cost. Every player holding a Shield can use it
  in the same race.
- **Secrecy.** Players see everyone's Shield balance but not who switched one on. The host sees the names.

## 3. Can anybody know the result, or the others' choices, in time to act?

The outcome of a race depends only on its seed and its config, and the engine ships to every browser as
WASM, so **whoever holds the seed before the inputs are frozen can compute the result**. The official seed
is created when the week is locked and reused at the start.

For an ordinary player in a normal week the answer is **no**: while Shields can still be changed there is no
seed, and when seed and config become public (from the moment the race is actually running) every player
write is refused. The countdown (3 s) exposes neither.

The holes are around that path:

| # | Who | How | Status |
|---|---|---|---|
| L1 | host | `lock`, `unlock`, `set-chaos` and `open-week` returned the raw race seed in their responses. Lock, read the seed, `unlock` (the seed was kept), change a Shield, lock again | **closed** (section 8) |
| L2 | host | with the seed known, change the Chaos card while the week is locked until the simulated losers suit (the card changes the finish order, not only the loser rule) | **closed**: there is no race seed before the start, and the card changes only while the week is open |
| L3 | everyone | an official race that fails after it started has published its seed; the week went back to `locked` on the same seed | **closed**: every start draws its own seed |
| L4 | everyone | a TEST race run while the week is open applied the real Shield choices and published them (`usedShield` per duck, pass-downs): one test race showed who had shielded, while everyone could still react | **closed** (section 8) |
| L5 | host | the admin dashboard lists every player's personal link, so the host can act as any player | accepted (section 9): handing out the links is the host's job. The dashboard no longer says who asked for a Shield |
| L6 | host | "Đua lại" voids a resolved race and runs it again, any number of times. No preview is needed to shop for an outcome | accepted (section 9): every void is public (`RACE_VOIDED`, the verdict of the old race) and keeps the same slots, loadouts and card |
| L7 | host | a race that finished but whose Season step failed on a DB error was dropped and the week reopened | **closed**: the step is tried again, then the race waits in `FINISHED` for the next boot, which resolves the stored result |

Out of scope by design: somebody with access to the server or its database. No seed scheme protects a game
from its own operator; the seed commitment only shows that the config did not change after the start.

A stronger scheme (publish a hash at lock, mix in entropy at the start, or use a public randomness beacon)
was considered and **rejected as disproportionate**: the same server would produce both values, and it adds
state that has to survive failures and re-races. What matters here is *when* the seed exists and *who* can
read it.

## 4. The mechanism

Code: `crates/server/src/season3/shield_slots.rs`.

### 4.1 Slots ("suất Khiên")

- A player **requests** a Shield while the week is open. A request costs nothing and can be withdrawn until
  the lock. It is a `SeasonShieldChoice` row, as before.
- When the week is locked, the requests of eligible players (hold at least one Shield, not resting, racing,
  not the ghost) are ordered by: fewest Shields used this season (`shieldsUsed`), then a draw from the
  week's seed. The first **2** get a slot.
- A slot burns 1 Shield at resolve, wherever the owner finished. A request without a slot burns nothing and
  starts no rest.
- Never by time of request: the people this game is built for are offline most of the week.

Why 2: with 8 ducks and 2 shielded, an unshielded duck's chance of a Scar rises from 25 % to 33 %. With 3
shielded it would be 40 %, with 4 it is a coin flip. At 10 ducks, 2 slots move it from 20 % to 25 %.

### 4.2 One race of rest

A player who used a Shield in **the last official race they took part in** this season cannot request one.
One race, not one calendar week: sitting a week out does not end the rest. A new season does. A denied
request, a TEST race, a failed race and a voided race never start one.

### 4.3 What does not change

Luật rừng; "always burned once it took effect"; 2 Scars → 1 Shield; no cap on holdings; Shields never enter
the engine (they are applied after the race, on the raw standings), so `ENGINE_BUILD_ID` is untouched.

### 4.4 Player page (`currentWeek.shieldState`)

| State | Copy |
|---|---|
| `available` | button "Đăng ký dùng Khiên" |
| `requested` (week open) | "Đã đăng ký · Huỷ" |
| `granted` (after the lock) | "Bạn có suất Khiên" |
| `denied` (after the lock) | "Hết suất Khiên": the Shield is kept |
| `resting` | "Khiên đang nghỉ" |
| `none` | "Bạn chưa có Khiên" |

### 4.5 Secrecy and reveal

Before the race runs, a player sees only their own state, and nobody, the host's dashboard included, gets
names or a count. `GET /api/races/:id` hides `usedShield` until `RACING`; then the race page shows "Có Khiên:
…" above the river. A player who was denied learns that demand exceeded 2; that much cannot be hidden.

## 5. What the server guarantees (the part that carries goal 3)

1. **The race seed is drawn inside the start transaction** and stored on the race, nowhere else. Until then
   the result does not exist, so nobody can know it.
2. **The week's seed decides only the preparation** (automatic loadouts, the slot draw). It is drawn at the
   first lock and kept for the life of the week, through `unlock`, a failed race and "Đua lại". So locking
   again cannot be used to draw the slots again; the proposal threw it away at `unlock`, which would have
   let a host repeat the draw.
3. **After the lock nothing that matters changes**: no card, no roster, no Shield. A real mistake is fixed
   by `unlock`, which reopens everything for everybody.
4. **A failed start gets a new race seed on the same preparation; a stored result is never re-run.** The
   Season step is retried on DB errors and then left to crash recovery. One exception: a result the Season
   rules refuse for good marks the race failed, otherwise its week would be stuck. The preflight at the
   start exists to rule that out.
5. **TEST races carry no Shield data.**
6. **No seed in any response before the race is running**, admin included.
7. **"Đua lại" keeps the preparation**: same slots, loadouts and card, new race seed.

No schema change: the slots between lock and start are a function of rows that cannot change while the week
is locked, computed the same way for the player page and for the start. The start writes them to
`RaceParticipant.usedShield`, which resolve reads. The undo of a re-race keeps working because the cost is
still exactly one Shield.

## 6. Alternatives considered

| Mechanism | Why not |
|---|---|
| First come, first served | rewards whoever is online when the week opens; this game promises that being offline costs nothing |
| Pure lottery among requesters | fair, but a player can lose the draw every time; "fewest uses first" fixes that with one clause |
| Sealed bid in Quack Points | a second economy to explain, and losing a slot to someone richer has nothing to do with the race |
| No cap, but only the first K pass-downs move a Scar | does not meet goal 1 (eight ducks can still shield), makes identical Shields behave differently, and dropped Scars shrink the future Shield supply |
| Second consecutive use costs 2 Shields | does not stop a player with three Shields, and breaks the one-boolean undo of a re-race |
| Recent users go last for slots, no hard cooldown | back-to-back use still happens whenever a slot is free |
| Priority to players holding a Scar | a Scar balance is 0 or 1 and resets when a Shield is forged: a priority that flips on and off is hard to explain |
| Cap on holdings, or expiry | no evidence of excess supply: about one Shield is forged per race in the long run |

## 7. A season model

`artifacts/shield-2027/sim.py` (output in `sim-out.md`): exchangeable ducks, NORMAL card every week, Luật rừng, 2 Scars
→ 1 Shield, 4000 seasons per row. Three player habits: **eager** (use a Shield as soon as one is held),
**coin** (half the weeks), **burst** (save everything for the last quarter of the season). It ignores the
other cards, friendships and how much a Scar hurts, so read it for shape, not for decimals.

8 ducks, 16 weeks:

| Habit | Policy | Shields in effect per race | races with 3 or more | most in one race | back-to-back uses per season | requests denied | Shields left at season end (all players) |
|---|---|---|---|---|---|---|---|
| eager | today | 0.83 | 0.0 % | 2 | 0.00 | – | 1.0 |
| eager | slots + cooldown | 0.83 | 0.0 % | 2 | 0.00 | 0.0 % | 1.0 |
| coin | today | 0.75 | 3.1 % | 5 | 0.19 | – | 2.1 |
| coin | slots + cooldown | 0.74 | 0.0 % | 2 | 0.00 | 4.8 % | 2.3 |
| burst | today | 0.81 | 12.4 % | **8** | 3.26 | – | 0.9 |
| burst | slots only | 0.50 | 0.0 % | 2 | 0.16 | 65 % | 6.1 |
| burst | cooldown only | 0.76 | 11.8 % | **8** | 0.00 | – | 1.7 |
| burst | slots + cooldown | 0.50 | 0.0 % | 2 | 0.00 | 60 % | 6.1 |

What it shows:

- **Supply is about one Shield per race.** Players who use Shields as they get them never crowd a race: the
  rules change nothing for them (first two rows).
- **The crowded race comes from hoarding**: everyone saving Shields for the end, or for one frightening
  card, puts up to all 8 ducks behind a Shield, and then the Scar is dropped. Slots end that. A cooldown
  alone does not.
- **The cost of slots is paid by hoarders**: in the burst rows six Shields are still unused when the season
  ends. That is the incentive working (a Shield is worth more used early), but it has to be said in the
  rules, and the owner should decide what a leftover Shield is worth (section 9).
- With 10 ducks the picture is the same; with a 30-week season hoarding gets worse without slots (13
  back-to-back uses per season) and leftovers larger with them (14).
- Today, under any habit, 5–11 % of Scars already land on a duck that did not finish in the bottom two.
  Slots keep that share from growing in a crowded week; they do not remove it, because that is Luật rừng.

## 8. The first step: rule-neutral hardening

Commit `b9ed037`, before the rules were built. Superseded since: the third row (the week's seed is now kept,
section 5 point 2), and `reseed-week`, which is gone because every start draws its own seed.

| Change | Where | Test |
|---|---|---|
| No admin answer carries `raceSeed`, `previousRaceSeeds` or `chaosSeed`. The `week` object of `lock`, `unlock`, `set-chaos` and `open-week` is an explicit allowlist (`AdminWeek`), and the row type can no longer be serialized at all | `season3/admin/rows.rs`, `season3/admin/actions.rs`, `season3/player.rs` | `admin_answers_never_carry_a_seed`: 15 answers checked for the three keys at any depth and for any seed value stored in the DB; `rerace-week` and `start-race` in `tests/live.rs` |
| A TEST race resolves with no Shield at all, on the live path and after a crash | `live/resolve.rs` (`shield_choices`) | `test_races_never_see_shield_choices`: two players confirm a Shield, a test race runs and is recovered, a second runs live: `usedShield` false everywhere, no pass-down, balances and choices untouched; then the official race uses both Shields. The test fails with the gate removed |
| `unlock` sets the week's race seed to NULL and deletes the automatic loadouts drawn from it (a player's own loadout stays). `lock` always draws a new seed, whatever the row holds. A seed an official race already ran on (a failed race) goes to `previousRaceSeeds`, like a re-seed | `season3/admin/actions.rs` (`lock`, `unlock`, `retire_race_seed`) | `unlock_drops_the_seed_and_relock_rerolls_auto_loadouts`, `lock_never_reuses_a_seed_left_on_an_open_week`, `unlock_after_a_failed_race_drops_the_public_seed` |

What the host will notice: nothing in the admin page (it never read those fields). After `unlock`, ducks
without a loadout of their own show no equipment until the next `lock`, which gives them a **new automatic
loadout**: automatic loadouts are drawn from the lock seed. After a failed race, `unlock` + `lock` is now
enough to get a fresh seed, and `reseed-week` then answers 409 (nothing failed on the new seed).

Checks: the whole server suite (259 tests), `cargo clippy --workspace --all-targets -- -D warnings` and
`cargo fmt --all --check` pass. No `.sqlx` data changed (the new queries are runtime queries).

The Codex peer reviewed the diff (static read, no test run) and found four things, all accepted and fixed:

| Finding | Fix |
|---|---|
| P0-01 (major): a week re-opened by the old build still holds its seed while `open`, and `lock` reused it | `lock` always draws a new seed; regression test starts from an open week that holds one |
| P0-02 (minor): after `unlock` the prep page kept showing automatic loadouts that the next `lock` replaces | `unlock` deletes the week's `auto` rows; `ready` rows stay |
| P0-03 (minor): the leak test compared answers only with the seeds left in the DB at the end, so a discarded seed returned under another key would pass | seeds are collected after every step |
| P0-04 (minor): the last `unlock` of a test was not asserted | status, week state and NULL seed asserted |

It found the allowlist, the TEST-race gate on both paths, the relock/start loadout agreement, re-seed and
re-race, the TS-oracle fixtures and rollback compatibility (existing nullable columns, same JSON shape) in
order.

## 9. Decisions

The owner fixed the first one and delegated the rest (2026-12-28).

| # | Question | Decision | Why |
|---|---|---|---|
| 1 | How many slots | **2, fixed** | Owner's choice. Easier to remember than a quarter of the lobby, and the same number at 8–11 ducks |
| 2 | Is the lock final | Yes for the card, the roster and Shields. `unlock` stays, and the draw survives it | The host needs a way out of a real mistake. Keeping the week's seed takes away the reason to abuse it |
| 3 | The host's powers | Personal links stay; who asked for a Shield is hidden; "Đua lại" stays, on the same preparation | Handing out links is how players get in. A re-race is public and can no longer change who is shielded. A second person holding the admin secret would lengthen a workflow that has to be short |
| 4 | Leftover Shields at season end | Lost, as before, and the rules page now says so | A new season starts everybody at zero, Quack Points included, so a conversion at the end would buy nothing |
| 5 | When to switch | The first week locked after the deploy, not a new season | On 2026-12-28 the season has 4 weeks left and 4 Shields in the pond (2, 1 and 1). Two slots a week and one race of rest still let every one of them be used, so nobody loses anything, and a season switch would be code to write now and delete later |

## 10. Tests

| What | Test |
|---|---|
| cap, fewest uses first, equal odds on a tie, request order irrelevant | `season3/shield_slots.rs` unit tests |
| slots with season use 2, 0, 0; denied keeps the Shield and does not rest; rest survives a skipped week; a request that slipped in while resting gets no slot; nothing shown in COUNTDOWN; card locked | `tests/live.rs` `shield_slots_over_three_weeks` |
| three starts after failures and an `unlock`: same slots, same loadouts, three different race seeds | `tests/live.rs` `a_new_start_keeps_the_preparation_and_draws_a_new_seed` |
| DB error after the finish: the race waits, start and unlock are refused, recovery resolves the same ranks | `tests/live.rs` `a_db_error_after_the_finish_keeps_the_result` |
| re-race restores the balances and keeps the slots | `tests/live.rs` `rerace_week_voids_the_race_and_restores_the_season` |
| TEST races show no Shield | `tests/live.rs` `test_races_never_see_shield_choices` |

The Codex peer reviewed this change too (static read). Four of its five findings were fixed: a later week
could be locked while an earlier one was being re-raced, so its slots were drawn on balances about to change
(`lock` now waits for the earlier week); a request could not be withdrawn once a re-race had taken its Shield
back; the player page mixed two database states when a race resolved in between; and the re-race test had
only one request for two slots. The fifth, a race the old build leaves in `FINISHED`, is a release step
(`13-release-readiness.md` §3) because the new build cannot tell such a race apart.

Its second pass on the fixes found three gaps, all closed with tests: `start-race` now makes the same check as
`lock` (a week an older build locked would have slipped past), `lock` without a `weekId` takes the earliest
open week, and a request stays withdrawable when a re-race starts a rest. That last round was checked by the
test suite, not by another peer pass.
