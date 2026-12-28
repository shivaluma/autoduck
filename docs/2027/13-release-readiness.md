# Release readiness

State: **live in production since Tuesday 2026-12-29, 02:12 ICT**, commit `d2605f1`. Checked after the deploy:
clean boot, row counts of all 38 tables identical, the same engine build id in the server and the served WASM,
race 261 (S3.17) replays, the rules page lists the ten events and the Shield rules. Backup taken first:
`autoduck-pre-s318-20261228T190448Z.db`, on the host and off it. Still open from §3: the lab race and the TEST
race on the host's setup (step 7). GitHub CI did not check this release: `ci.yml` has not parsed since at least
2026-11-11 (an unquoted `: ` in the docker job's name), so the gates of step 2 ran locally.

## 1. What ships

| Part | What changes for the audience |
|---|---|
| Engine `S3.18` | six new river events (Crocodile, Mother Duck, Ticket P0, Quacken, UFO, Rollback) next to the four of S3.17; the ducks an event will hit are named 2.5 s before it starts; the order of the ducks inside the simulation is drawn from the seed (the S3.17 roster-slot bias is gone) |
| Race view | a show for each event; a danger zone that follows the week's card, quiet until the final stretch; a camera that commits to the cut line late in the race; a verdict plate when the position is settled |
| After the race | an incident report per loser and awards, built from the recorded events only |
| Tools | `race-cli balance fairness` (slot fairness on identical ducks), per-event tables in `balance drama` |
| Shield rules | at most 2 Shields per race (fewest used this season first, then a draw), one race of rest after using one, a request without a slot costs nothing (`16-shield-mechanics.md`) |
| No early result | the race seed is drawn by the start itself, so the result does not exist before it; no API answer carries a seed; who has a Shield is shown when the race runs; the card is fixed once the week is locked; a stored result is never raced again |

No schema change, no data migration, no new environment variable, no new dependency. Old races are untouched:
they replay from their stored tracks.

## 2. Evidence

| Check | Result |
|---|---|
| `cargo test --workspace` | 512 passed, 0 failed, 3 ignored (the first full run had 2 failures: tests that assumed `ducks[0]` is the lowest id, fixed). That run started before the last server review fix, which added one test; the server suite re-run after it: 259 passed |
| `cargo test -p race-core --features ts-compat` | all passed: the TypeScript-oracle digests are unchanged |
| `cargo clippy --workspace --all-targets -- -D warnings` (and `--all-features`), `cargo fmt --all --check` | clean |
| `race-cli golden check`, `corpus pin --check` | 42 / 42; new frozen entry `engine=2.0.0 balance=S3.18` |
| `node scripts/ci/wasm-determinism.mjs` | 42 / 42; WASM `engineBuildId` = native `62fed3b3ad6b…` |
| `race-cli fuzz --cases 2000`, `--adversarial` | 0 failures (1996 finished + 4 rejected configs; 358 + 1642) |
| Web unit tests (`pnpm test`) | 146 passed |
| `tsc --noEmit`, `eslint .` | clean; 12 lint warnings, all older than this work |
| `vite build`, `scripts/check-client-bundle.mjs` | pass |
| Server, end to end | 6 TEST races on the S3.18 binary against a scratch DB: countdown, live race, resolve, stored track, exactly two losers each |
| Rendered races | every new event watched in a real lab race, before and after the review fixes; no console or page error (`11-playtesting-results.md`) |
| Fairness | two independent samples of 100 000 races at 8 ducks: bottom two by slot 24.73–25.34 % (p = 0.065) and 24.84–25.23 % (p = 0.572); 35 946 Rollback races p = 0.342; 5, 12 and 16 ducks without a slot effect; 0 timeouts, 0 invalid results. S3.17 on the same test: 22.1–27.7 %, p < 0.001 (`09-fairness-and-randomness.md`) |
| Balance | leader at 75 % wins 30.6 % (S3.17: 29.8 %); last at 75 % stays last 18.9 % (20.3 %); last-place changes per race 6.45 (4.15); photo finishes for last place 25.1 % (23.3 %); loadout and temperament win rates in `docs/balance/S3.18.md` |
| Frame rate | no regression against S3.17 in alternating runs; the absolute frame rate on the host's real setup is **not** measured (`12-performance-benchmarks.md`) |
| Independent review | three passes by the Codex peer; every accepted finding fixed (`11-playtesting-results.md` §4) |

## 3. Release steps (Tuesday or later, never a Monday)

1. `git log origin/main..main`: the local commits of this work, nothing else.
   **No race may be in flight at the deploy**: the last week is `resolved`, or `open`/`locked` with no race.
   The old build does not store Shield slots on a race, so one it leaves in `FINISHED` would be resolved by
   the new build without its Shields.
2. Re-run the cheap gates on the release commit: `env SQLX_OFFLINE=true cargo test --workspace`,
   `cargo run -p race-cli --release -- golden check`, `pnpm build`, `node scripts/ci/wasm-determinism.mjs`,
   `pnpm test`, `pnpm lint`, `pnpm check:bundle`.
3. `git push origin main` (CI runs the same gates).
4. Back up the production DB **first**: `autoduck backup --force` in the running container.
5. Deploy through the Dokploy MCP (the webhook is broken): build `./Dockerfile` from `main`, replicas 1,
   stop-first, stop grace period ≥ 150 s.
6. After the deploy: `/api/health` answers `{"ok":true,"db":true}`; open `/dev/race-lab` with the secret and
   run one lab race (it runs in the browser and writes nothing); open an old race page and play its replay;
   open `/season-3/rules` and check that the ten river events and the "2 suất Khiên" rule are listed.
   Reload the host page (`/admin/season-3`): a tab from before the deploy expects a field that is gone.
7. **Before the next Monday**, on the host's real setup (visible Chrome, Teams sharing the window): run one
   TEST race from the Race Desk and watch for stutter. This is the one check that could not be done here.

What changes at the moment of the deploy: the engine build id changes, so a browser tab left open on a live
race page falls back to server snapshots until it is reloaded. Nothing else needs a reload.

## 4. Rollback

Redeploy the previous image (git `09f059e`, engine S3.17). The database needs nothing: no schema was
changed. The old Shield rules come back with it: every request counts again, so tell the players. Races run on S3.18 stay stored with their own version and track.

Not verified: how the **old** client plays the replay of a race recorded on S3.18 (its event stream contains
kinds and a beat type the old client does not know). That path was not run. If a rollback is needed after an official S3.18 race, check that race's page first.

## 5. Risks, in order

1. **Nobody has watched it with an audience.** Readability on a Teams share, whether 2.5 s is enough to find
   the named ducks, whether Ticket P0 lands as a joke: all open until the first Monday.
2. **Frame rate on the host's machine** during a screen share is unmeasured (step 7).
3. **A new balance version is a new game for the players' loadouts.** Win rates stayed inside their bands in
   2000 mixed races, but SPEED builds drifted down by about 1.5 standard errors; look again after four weeks.
4. **Old client, new replay** after a rollback (section 4).
5. **Sound**: the new cue on event beats was not listened to against the music.

## 6. Definition of done, honestly

| Item | State |
|---|---|
| Existing product understood, external research done, concepts compared, direction chosen | done (`00`–`04`) |
| New edition implemented and runnable | done |
| Host workflow unchanged and short; players can stay offline | unchanged by this work |
| Shields work | new use rules built and tested end to end (`16-shield-mechanics.md` §10); Luật rừng, cost and forging unchanged |
| Exactly two valid losers | 0 invalid results in every simulation run; 6 of 6 server races |
| Randomness and fairness validated | done, with the limits stated in `09` §5 |
| Outcomes recorded reliably; history protected | unchanged mechanisms; no schema or data change |
| Visually impressive, mechanical variety, understandable in chaos | built and inspected from screenshots; **not judged by people yet** |
| Camera tested | unit tests (causality, seeks, rollback) and rendered runs over six cards and two lobby sizes |
| Opening and ending | ending reworked (final stretch, deciding moment, verdict); opening unchanged |
| Character animation | unchanged; new reactions only inside event shows |
| Audio appropriate | one new cue; **not listened to** |
| Repeated races vary | ten event kinds in two slots; no cross-week anti-repetition (needs a schema change, D16) |
| Tests, type check, lint, production build | pass |
| Rendered gameplay inspected | done |
| Performance measured | measured as a comparison; absolute frame rate on the target setup **open** |
| Critical review findings resolved | done |
| Documentation matches the implementation | done (`04`–`16`, `docs/balance/S3.18.md`) |
| Ready for a human to review and release | released 2026-12-29 |
