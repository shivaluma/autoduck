# Shield mechanics: research and proposal

Asked by the owner on 2026-12-28: a new way for players to use the Season Shield that (1) keeps one race
from having too many Shields, (2) keeps a player from shielding week after week, and (3) makes sure nobody
can know the result before the race and use that knowledge.

This is a **proposal plus the hardening already done**. The rule changes (sections 4–6) are not implemented:
they change who gets a Scar, and five choices in section 9 belong to the owner. The leaks of section 3 that
could be closed without touching a rule are closed (section 8).

Method: a read of the current code (every statement below has a file reference in section 10), a design
review by the Codex peer on a neutral brief, and a small season model (section 7).

## 1. Proposed rules, as a player reads them

> Mỗi tuần có tối đa **K suất Khiên**. Nhiều người đăng ký hơn thì ưu tiên ai dùng Khiên ít hơn trong mùa;
> bằng nhau thì bốc thăm.
> Có suất thì mất **1 Khiên** dù về đích ở đâu. Không có suất thì giữ nguyên Khiên.
> Vừa dùng Khiên xong thì **nghỉ Khiên ở lần đua kế tiếp**.

K is shown on the page, not memorised: a quarter of the ducks racing that week, rounded down, at least 1
(8–11 ducks: 2; 12–15: 3; 16: 4). Luật rừng does not change.

## 2. How Shields work today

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
| L2 | host | with the seed known, change the Chaos card while the week is locked until the simulated losers suit (the card changes the finish order, not only the loser rule) | closed for a host using the admin UI or API by L1; the card is still editable while locked (section 5) |
| L3 | everyone | an official race that fails after it started has published its seed; the week went back to `locked` on the same seed, and an `unlock` reopened Shields on a result anyone can compute | **closed for players** (section 8): `unlock` now throws the seed away. A host can still start the locked week again on the published seed; `reseed-week` is the remedy and section 5 point 3 the fix |
| L4 | everyone | a TEST race run while the week is open applied the real Shield choices and published them (`usedShield` per duck, pass-downs): one test race showed who had shielded, while everyone could still react | **closed** (section 8) |
| L5 | host | the admin dashboard lists every player's personal link, so the host can act as any player | open: owner decision (section 9) |
| L6 | host | "Đua lại" voids a resolved race and re-rolls it, any number of times. No preview is needed to shop for an outcome | open: owner decision (section 9); every void is recorded as a `RACE_VOIDED` event |
| L7 | host | a race that finished but whose Season step failed can be dropped and the week reopened (found by reading the failure path in the review; not reproduced) | open: fix belongs with section 5 |

Out of scope by design: somebody with access to the server or its database. No seed scheme protects a game
from its own operator; the seed commitment only shows that the config did not change after the start.

A stronger scheme (publish a hash at lock, mix in entropy at the start, or use a public randomness beacon)
was considered and **rejected as disproportionate**: the same server would produce both values, and it adds
state that has to survive failures and re-races. What matters here is *when* the seed exists and *who* can
read it.

## 4. The proposed mechanism

### 4.1 Slots ("suất Khiên")

- `N` = official ducks racing that week (not skipped, not ghosts). `K = max(1, floor(N / 4))`.
- A player **requests** a Shield while the week is open (same button as today, new wording: "Đăng ký dùng
  Khiên"). A request costs nothing and can be withdrawn until the lock.
- At lock the requests of eligible players (hold at least one Shield, not on cooldown, racing) are ordered
  by: fewest Shields burned this season; then a draw from the week's lock seed. The first `K` get a slot.
- A slot burns 1 Shield at resolve, wherever the owner finished. A request without a slot burns nothing and
  starts no cooldown.
- Never by time of request: the people this game is built for are offline most of the week.

Why a quarter: with 8 ducks and 2 shielded, an unshielded duck's chance of a Scar rises from 25 % to 33 %.
With 3 shielded it would be 40 %, with 4 it is a coin flip. At 10 ducks, 2 slots move it from 20 % to 25 %.

### 4.2 Cooldown

A player whose Shield was burned in **the previous official race they took part in** cannot request one this
week. One race, not one calendar week: skipping a week does not clear it. A new season clears it. A denied
request, a TEST race, a failed race and a voided race never start one.

### 4.3 What does not change

Luật rừng; "always burned once it took effect"; 2 Scars → 1 Shield; no cap on holdings; Shields never enter
the engine (they are applied after the race, on the raw standings).

### 4.4 Player page states

| State | Copy |
|---|---|
| can request | Đăng ký dùng Khiên |
| requested, week open | Đã đăng ký · Huỷ được cho tới khi khoá tuần |
| slot granted (after lock) | 🛡️ Tuần này bạn có Khiên |
| no slot (after lock) | Hết suất · Bạn vẫn giữ nguyên Khiên |
| cooldown | Khiên đang nghỉ · Dùng lại được sau lần đua này |
| no Shield | Bạn chưa có Khiên |

Today the button says "ĐÃ BẬT" as soon as it is clicked; with slots that would be a promise the game cannot
keep.

### 4.5 Secrecy and reveal

Nobody sees names or counts of requests before the race is running: not the players, and not the host's
dashboard. The granted Shields are revealed on the race screen when the race starts ("Tuần này có 2 Khiên:
…"), which is also a good beat for the show. A player who was denied a slot learns that demand exceeded K;
that much cannot be hidden.

## 5. What the server has to guarantee (the part that carries goal 3)

1. **The outcome seed is drawn inside the start transaction** and stored on the race, nowhere else. The
   seed kept on the week from the lock is used only for what is shown at lock (automatic loadouts, the slot
   draw). The start must then read the loadouts stored at lock instead of deriving them again.
2. **Lock is final for everything that matters.** After the lock: no card change, no roster change, no
   Shield change. If a real mistake must be fixed, unlocking throws away the lock seed, so everything drawn
   from it is drawn again.
3. **A failed start gets a new seed; a finished race is never re-run.** Before `FINISHED`: same frozen
   preparation, fresh outcome seed. After `FINISHED`: only the Season step is retried, from the stored
   result.
4. **TEST races carry no real Shield data.**
5. **No seed in any response before the race is running**, admin included.
6. **A re-race keeps the original preparation**: same slots, same loadouts, same card; only the outcome seed
   is new. It is refused once a later week has opened.

Without a schema change (the database is in compat mode) this works with what exists: the request is the
`SeasonShieldChoice` row; between lock and start the slots are a pure function of frozen inputs (roster,
requests, balances, season use counts, lock seed), computed the same way for the player page and for the
start; at the start they are written to `RaceParticipant.usedShield`, which resolve then reads instead of
the requests; the reason for each denial can go in the `CHAOS_RESOLVED` metadata next to `shieldPassDowns`.
The existing undo of a re-race (one boolean, one Shield) keeps working because the cost stays exactly 1.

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

## 8. Done now (rule-neutral hardening)

Three changes in `crates/server`, none of which changes a rule, the schema or a stored result. Committed
locally on 2026-12-28, not deployed.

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

Left as they are, on purpose:

- A week that stays `locked` after a race failed can be started again on the same, now public, seed without
  an `unlock`. Players cannot change anything while it is locked; the host can (L2). `reseed-week` exists
  for this case.
- The admin dashboard still lists who switched a Shield on, and every player's personal link (L5).

## 9. Decisions for the owner

1. **K.** A quarter of the lobby (proposal), or a fixed 2?
2. **Is the lock final?** The proposal needs "after the lock nothing that matters changes". If the host
   wants to keep a free `unlock`, slots must be drawn at the start instead and players learn on the race
   screen whether their Shield counted.
3. **The host's powers.** Should the dashboard keep every player's personal link (L5), and should "Đua lại"
   stay a one-click action (L6)? If the host also races, both are a way around every rule above. Options:
   keep as is and say the host is the trusted referee; or a second person holds the admin secret.
4. **Leftover Shields at season end.** Lost (today), or converted (for example into Quack Points) so that
   a denied slot late in the season is not a pure loss?
5. **When to switch.** Mid-season changes to who gets a Scar are a bigger thing than new river events. The
   natural moment is the first week of a season.

## 10. Code references

Current behaviour (paths under `crates/server/src`): Shield request and its checks `routes/season3.rs`
(475–542, 622–635), `season3/player.rs` (633–675); burn and use `season3/resolution.rs` (327–329, 563–581);
Luật rừng `season3/resolve.rs` (263–302) and the forge (315–328); seed at lock `season3/admin/actions.rs`
(945–957), reused at start `live/start.rs` (134–138, auto loadouts 149–165); unlock (964–987), set-chaos
(551–558), skip (800–876); TEST race reading the week's choices `live/resolve.rs` (150–159, 299–328,
449–461); what a race exposes and when `routes/races/detail.rs` (299–305, 333–337, 366) and
`live/session.rs` (186–197, 249–279); failure and recovery `live/race.rs` (283–303), `boot/recovery.rs`
(92–159); re-race `season3/admin/rerace.rs` (56–85, 229–259, 342–403, 524–550); the dashboard's personal
links and Shield names `season3/admin/dashboard.rs` (330–333, 389–393). Engine: the WASM build exports the
full simulation (`crates/race-wasm/src/engine.rs`).

Suggested acceptance tests for the rule work (from the review; none written yet): the engine loadouts at
start equal what the lock showed; two simultaneous starts produce one race; three requests with season use
0, 0, 2 give the slots to the two zeros; request order and repeated toggling never change the slots; a
skipped week does not clear a cooldown; a denied request starts none; a crash while racing keeps the slots
and draws a new seed; a failure after `FINISHED` resolves the stored result and never a fresh race; a
re-race restores balances and keeps the same slots; nothing about Shields is visible before the race runs.
