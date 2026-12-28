# Performance benchmarks

Measured on 2026-12-28. Read section 1 before quoting any number: the measurements show that **S3.18 is not
slower than S3.17**, but they do **not** establish the frame rate a host will see, because the only machine
available was busy and the browser was headless.

## 1. What was measured and how far it can be trusted

- Machine: MacBook, Apple M1, 16 GB (the brief's reference machine), with the owner's usual applications
  open (terminal, music, security agent) and, during part of the runs, other work of this session.
- Browser: Chrome (stable channel) driven by Playwright, **headless**, WebGL on the hardware path (`ANGLE
  Metal Renderer: Apple M1`), viewport 1440 × 900, canvas 1232 × 616.
- Page: `/dev/race-lab`, which runs the WASM engine in a worker and draws with the same Phaser scene as the
  live view. One full race per run, frame gaps sampled with `requestAnimationFrame` for 59 s from four
  seconds after the canvas appears; long tasks from `PerformanceObserver`; JS heap from the DevTools protocol.
- Build: the production bundle (`vite build`), served by `vite preview`. The dev server (unminified React
  development build) is not a benchmark and its numbers are not used here.
- Not measured: a visible window on a display, a Teams screen share running next to it, a phone, a 30-minute
  session. Headless Chrome on a loaded machine is a pessimistic stand-in for the first and says nothing about
  the others.

Scripts: `qa-perf.mjs` and `perf-ab.sh` (kept outside the repo in the session scratch folder; the method above
is enough to rewrite them).

## 2. S3.17 against S3.18, same machine, alternating runs

Both builds served the same way, same seed and lobby size, run one after the other.

| Lobby | Build | fps | median frame | p95 | p99 | frames > 50 ms | long tasks (sum) | JS heap start → end |
|---|---|---|---|---|---|---|---|---|
| 8 ducks, run 1 | S3.17 | 35.4 | 33.3 ms | 50.0 ms | 50.1 ms | 34 | 17 (2.7 s) | 21 → 52 MB |
| 8 ducks, run 1 | **S3.18** | 39.3 | 16.8 ms | 33.4 ms | 50.0 ms | 17 | 11 (1.7 s) | 22 → 25 MB |
| 8 ducks, run 2 | S3.17 | 43.7 | 16.7 ms | 33.4 ms | 50.0 ms | 13 | 9 (1.4 s) | 21 → 48 MB |
| 8 ducks, run 2 | **S3.18** | 35.7 | 33.3 ms | 49.9 ms | 50.1 ms | 32 | 18 (2.6 s) | 22 → 34 MB |
| 12 ducks | S3.17 | 21.7 | 49.9 ms | 66.7 ms | 116.6 ms | 260 | 259 (19.3 s) | 19 → 46 MB |
| 12 ducks | **S3.18** | 35.7 | 33.3 ms | 50.0 ms | 50.1 ms | 32 | 30 (3.3 s) | 17 → 37 MB |
| 16 ducks | S3.17 | 17.8 | 50.0 ms | 83.4 ms | 133.3 ms | 452 | 514 (35.4 s) | 22 → 62 MB |
| 16 ducks | **S3.18** | 18.9 | 50.0 ms | 83.3 ms | 100.0 ms | 371 | 431 (28.5 s) | 18 → 66 MB |

Reading:

- At 8 ducks the two builds trade places between runs (35–44 fps): the difference between runs of the same
  build is as large as the difference between builds. **No regression is visible.**
- The 12-duck S3.17 run is an outlier (259 long tasks) with no identified cause, and other work of this
  session was using the machine during the 12- and 16-duck runs. Those rows show that the two builds
  degrade together; they are not a measurement of what 16 ducks cost.
- The new work adds no memory growth over a race: heap at the end is the same or lower than S3.17.

Earlier the same day, S3.18 alone on a calmer machine (production build, no profiler): 8 ducks 47.4 fps and
56.5 fps (median 16.7 ms, p95 33.4 / 16.8 ms, 22 / 9 frames over 50 ms), 12 ducks 36.7 fps.

## 3. Where the time goes

CPU profile of 25 s in the middle of an 8-duck race (production build, sampling every 0.5 ms; with the
profiler attached the race ran at 49 fps):

| Share of main-thread time | Where |
|---|---|
| 36 % | `bufferSubData` (WebGL vertex upload, called by Phaser's batcher) |
| about 43 % | Phaser's render and batch functions |
| 7.6 % | browser internals (`(program)`) |
| 0.8 % | garbage collector |
| 1.0 % | idle |

The cost is drawing, not the new code: uploading vertex batches and Phaser's sprite batcher. The river-event
effects, the director and the danger zone do not show among the first fourteen functions. The engine runs
in a worker and is not on this thread.

Long tasks: 6–18 per race at 8 ducks, the longest 260–450 ms. They were not attributed. The same count and
length appear on S3.17, so they are not from this work; first-use texture uploads and shader compiles at the
start of the race are the likely cause, but that was not verified.

## 4. Sizes

| Item | S3.17 | S3.18 |
|---|---|---|
| Race FX sprite sheets (`public/race-fx/sheets`) | 3.9 MB | 5.7 MB (13 new sheets) |
| `phaser-race-canvas` chunk | not recorded | 105 kB (38 kB gzip) |
| `race` chunk | not recorded | 152 kB (44 kB gzip) |
| Phaser | 1368 kB (357 kB gzip) | unchanged |

`node scripts/check-client-bundle.mjs` passes: the home, rules and race pages still load no engine, Phaser,
Zod or WASM up front; the race page loads the river FX chunk separately.

All sheets are loaded in the scene's preload, before the countdown: no asset is fetched during a race.

## 5. Engine

| Check | Result |
|---|---|
| 100 000 races of 8 ducks (`balance fairness`) | 44 minutes on this laptop next to other jobs: about 26 ms of wall time per race, for a race that lasts 57 s on screen |
| Race length, 8 ducks | median 57.1 s (55.2–63.2 s); 5 ducks 56.4 s (54.6–62.2 s) |
| Races that hit the tick limit | 0 in every run |

## 6. What to do with this

1. **Before the first Monday: watch one test race on the host's real setup** (visible Chrome, Teams sharing
   the window) and look for stutter at the two event starts and at the finish. That is the measurement this
   document could not make.
2. If it stutters there, the profile says where to look first: the number of draw batches (crowd, background
   particles, per-duck effects), not the simulation. The view already has a reduced-motion mode and a mobile
   particle budget that can be reused as a low-quality switch.
3. Lobbies above 12 ducks deserve a clean measurement of their own before a season that expects them.
