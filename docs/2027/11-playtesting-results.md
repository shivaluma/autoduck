# Playtesting results

What was actually run and watched for S3.18, what it turned up, and what was not covered. Everything ran on
2026-12-28 on a laptop against a scratch database; nothing here touched production. "Watched" means a model
looked at screenshots of real rendered races taken at known ticks: **no person has watched these races yet.**
The first real audience is the team on a Monday, and section 5 says what to look for then.

## 1. What was run

| What | How | Count |
|---|---|---|
| Headless simulations, tuning | `race-cli balance drama`, six tuning rounds (6000–8000 races each) and the final run (8000) | about 46 000 races |
| Headless simulations, fairness | `race-cli balance fairness` (identical ducks) | 100 000 at 8 ducks, plus 5, 12 and 16 ducks and a second 100 000 (`09-fairness-and-randomness.md`) |
| Headless simulations, loadouts | `race-cli balance mixed --races 2000` | 2000 |
| Fuzz | `race-cli fuzz --cases 2000`, and `--adversarial` | 2000 + 2000, 0 failures |
| Rendered lab races (`/dev/race-lab`), one per new event | seeds picked so the mid-race event is the one under test, screenshots at fixed ticks around both events, the settle and the verdict | 6 events, each run at least twice (before and after the review fixes) |
| Rendered lab races by Chaos card | NORMAL, REVERSE, DUO, BOUNTY_HUNT at 8 and 14 ducks, CONSTRUCTORS at 8, CUT_LINE at 14; a 600 × 900 viewport; reduced motion | 13 runs (director work) |
| Rendered lab races by lobby size | 8, 12 and 16 ducks | frame-time runs (`12-performance-benchmarks.md`) |
| `/dev/race-fx` simulator | each of the 10 river events played on a still field | all 10 |
| Server races, end to end | `start-race` with `test: true` on the S3.18 server: countdown, live race, resolve, stored track | 6 races (ids 6–11 of the scratch DB) |

Lab seeds for an 8-duck lobby (the 32-byte seed is the byte repeated): `03` Ticket P0, `0c` Quacken, `1a` UFO,
`1d` Rollback, `0a` Mother Duck (mid-race), `5c` Crocodile (mid-race) with Mother Duck in the final stretch.

## 2. What the rendered races showed

Screenshots: `docs/2027/screenshots/`.

- **Each new event reads without sound.** The banner names the event and its rule; for Quacken, UFO and
  Ticket P0 it also names the ducks (`01-quacken-warning-names-targets.jpg`: "Xúc tu đang nhắm: Dzịt 1,
  Dzịt 3, Dzịt 2"), and those ducks carry a "BỊ NHẮM" tag for the 2.5 s of warning.
- **The UFO swap is followable**: two beams of the same colour, then "ĐỔI CHỖ!" with "LÊN HẠNG!" and "TỤT
  HẠNG!" on the two ducks and a feed line naming both (`03`, `04`).
- **Ticket P0** shows the ticket on its holder and every pass in the feed ("Dzịt 1 đẩy ticket P0 sang
  Dzịt 2!"), so the blow can be traced back (`05`).
- **Rollback** dims the field, shows "TUA NGƯỢC −2.7s" and the banner says that used items do not come back
  (`06`).
- **The danger zone stays quiet until it matters.** Before the leader is at 74 % the board only draws the
  cut line; after that the two rows turn red with "VÙNG NGUY HIỂM" and the names, labelled "Theo vị trí ·
  Khiên, Luật rừng tính sau" (`08`). The verdict plate ("CHỐT VÙNG NGUY HIỂM", `09`) appears when the
  position is settled, with the same label.
- **Server races** recorded `balanceVersion S3.18`, a result digest, a replay track and exactly two losers in
  all six; three of them drew new events (Mother Duck + Crocodile, Ticket P0 + Flash Flood, Crocodile + Flash
  Flood).
- No console error and no page error in any run.

## 3. Problems found by watching, and what was done

| Found | Fix |
|---|---|
| The event banner covered the title row of the canvas | banner rest position lowered (desktop 112 px, phone 84 px) |
| Twelve-frame loops blinked: the sheet animation ran over frames that do not exist | frame range named explicitly (`components/racing/race-fx.ts`) |
| An effect stayed on screen after a seek in a replay | `riverFx.reset()` on every seek; later a full hard reset (review RACE-06) |
| The feed line of a beat showed player ids | names passed to `riverEventFeedLine` |
| Mother Duck's banner promised "nobody overtakes"; items still hit during her event, so a duck can lose a place | copy and rules changed to what the engine does: she reorders nobody, gaps halve, items still hit |
| The danger zone and the board ignored the week's card in replays | `chaosConfig` passed to the canvas and the board in the live view and the replay player |
| Screenshots taken on wall-clock delays missed short events (Quacken lasts 1.5 s) | the capture script waits on engine ticks |
| Captures timed out when heavy jobs ran next to the browser | browser runs are done with the simulation jobs paused |

## 4. Independent review (Codex peer, read-only)

Five passes: the engine delta, a verify of the engine fixes, the browser delta, a verify of the browser
fixes, and the server hardening (`16-shield-mechanics.md` §8, findings P0-01…04). Every finding was traced in
the code before it was accepted. The peer reads; it does not build or run tests.

| Id | Finding | Outcome |
|---|---|---|
| RIV-01 | Mother Duck does not strictly keep the order when an item hits | not an engine defect; the wording was wrong and was fixed |
| RIV-02 | Rollback restored progress but ducks kept drifting sideways | fixed, with a test |
| RIV-03 | An event announced before 84 % can start at about 90 % | documented as measured (83.4 % on average, 89.8 % at most in 8000 races); the "last tenth" promise was removed |
| FAIR-01 / FAIR-02 / NEW-01 | fairness tool: wrong scaling of one test, zero races, seed-range overflow | fixed |
| ORDER-01 | four tie-breaks still used the player id after the seeded order | fixed |
| RACE-01 | an unknown event kind named like an object key (`constructor`) could throw in the view | fixed: own keys only, and the dispatch cannot stop playback |
| RACE-02 / RACE-03 | a missed or repeated beat could release the wrong UFO pair or duplicate a ticket | fixed: beats match by duck and are idempotent |
| RACE-04 / RACE-05 / RACE-06 | camera state, a photo-finish callback and particles could outlive a seek or a scene restart | fixed: transient reset on every seek, a real dispose, hard reset of effects |
| RACE-07 | with no card known the board marked the bottom two as a guess | fixed: nothing is marked when the card is unknown |
| RACE-06, at the verify | PARTLY: after a seek the banner and the tint still animated away (240–360 ms) and a camera flash or shake kept running | fixed: a seek clears banner, tint and the event's camera effects at once. Watched: six seeks through a Ticket P0 replay, forwards and backwards, no stale effect, no console error |
| NEW-01, at the verify | a re-simulated replay whose config has no card got the recorded card on the board but not on the canvas | fixed: the canvas receives the recorded card type too |
| RACE-08 | the incident report used the final losers of a group card to describe earlier moments | fixed: those sentences exist only for cards with a fixed rank line |

The verify pass confirmed RACE-01…05, 07, 08 and the three hypotheses (ticket history per slot, the
development hook, the tick rate after a scene restart) as fixed.

Left as they are, on purpose: exact finish-time ties are still broken by player id (the finish time is
interpolated inside the tick, so an exact tie needs two identical 64-bit values); the live view still updates
React state per delivered frame (older than this work).

## 5. Not covered: check on the first Mondays

- **No human audience yet.** Whether the banners are readable on a Teams share at the usual size, whether
  2.5 s of warning is enough to find the named ducks, and whether Ticket P0 is funny or only confusing are
  open until people watch.
- **Sound** was not listened to: the new cue plays on beats, its level against the music is unjudged.
- **Phones**: one narrow viewport (600 × 900) was captured during the director work; no real phone.
- **Lobbies above 16** were simulated in fuzz but not watched.
- **Long sessions**: no run of many races in one tab to look for a slow leak (one race: see the heap numbers
  in `12-performance-benchmarks.md`).
- **Old replays** from S3.17 and earlier play from stored tracks and were opened on the scratch DB (races
  1–5, S3.17); production history was not opened.
