# ĐUA DZỊT 2027 — concept exploration

Date: 2026-12-28. Seven concepts for the 2027 edition, scored with the weights in the brief, then the four ways a race outcome can be produced. Evidence references ("01 §B1") point at `01-research-and-references.md`; "audit" is `00-current-product-audit.md`; the contract is `06-race-mechanics.md`.

**Result in one paragraph.** With the brief's weights the physics obstacle course (B) scores highest, 4.10 out of 5, because 55 % of the weight sits on spectacle, memorable moments and replayability and only 10 % on feasibility and maintenance. The evolved river race (A, the lead's choice) scores 3.75, third, level within scoring noise with a knockout-gate variant (F, 3.80) and ahead of a presentation-only edition (A0, 3.60). Raising entertainment to 35 widens B's lead. Raising feasibility to 15 puts F, A, B and A0 within 0.07 of each other. A is still the right call for 2027, for reasons the matrix does not price: the owner's brief rules out a different game, the first Monday of 2027 is 4 January, and A keeps the tuned balance and the audit trail. The matrix does say where 2028 should look, and section 5 says what to prototype.

Constraints every concept has to meet: fully automatic, about 60 seconds, 8–15 ducks, watched on a shared call tile at 7.5–30 fps (01 §H7), a full ranking for the Chaos cards and Season meta, a result that can be verified afterwards, one host and one maintainer.

## 1. The concepts

Person-week figures are our estimates and have not been validated.

### A0. Presentation-only edition (baseline)
The S3.17 engine untouched. All work goes into the canvas: danger zone, race director, photo finish, incident report, trust display, rare visual encounters.
- Loop: unchanged race; the screen finally shows who is losing.
- Visual identity: the 2026 river with a broadcast layer.
- Spectator readability: best of the seven; one question on screen, nothing new to learn.
- Pacing: S3.17's (two events, late catch-up); 26.8 % of races have no lead change after 75 %.
- Memorable moments: photo finishes at the cut (23.3 % of races), named incidents from existing items and events.
- 52-week replayability: four event kinds, five themes, twelve items; the risk is "same as last year" by March.
- Zero-input suitability: complete.
- Fairness and auditability: unchanged engine, frozen digests untouched; adds the commitment display.
- Shield compatibility: unchanged; the zone must still be reconciled with Luật rừng.
- Host complexity: unchanged (prepare, lock, start).
- Feasibility here: 2–3 person-weeks; no engine release.
- Maintenance: lowest; TypeScript only.
- Browser performance: no change.
- Originality: low on the river, real in the trust display (commodity pickers draw the winner first, 01 §A10).
- Team-culture fit: the report and awards carry the in-jokes; the race itself adds none.

### A. Evolved river race (the contract; chosen)
A0 plus six new river events with new primitives (swap, hot potato, formation, rewind, launch, chase).
- Loop: unchanged race, two announced events from ten kinds.
- Visual identity: the river plus office-incident set pieces (Ticket P0, Rollback Production, Mother Duck's roll call).
- Spectator readability: good with the zone; six new rules arrive through 2.5 s banners, and two kinds (swap, rewind) break "further ahead is better".
- Pacing: as S3.17, with wilder middles; late slot still catch-up heavy (52 % of late weight).
- Memorable moments: ticket blows, tentacle flings, a swap; each is a named, replayable incident.
- 52-week replayability: better than A0, but the four old kinds still fill 62 % of the year's slots and a third of races show nothing new (`02-design-insights.md` §2).
- Zero-input suitability: complete.
- Fairness and auditability: same seeded engine and audit trail; the swap and the rewind carry a perception risk (01 §A7, §C4, §C5); needs a new balance write-up.
- Shield compatibility: unchanged.
- Host complexity: unchanged.
- Feasibility here: 3–6 person-weeks, under way in the working tree; the rewind is the risky part (audit §8.7).
- Maintenance: six more kinds to keep balanced, drawn, voiced and documented (01 §A4).
- Browser performance: no change; more sprite sheets.
- Originality: high. No comparable product has workplace-incident events; the rewind and the formation have no precedent at all, which is also their risk.
- Team-culture fit: highest. The event names are the team's own vocabulary.

### B. Physics obstacle course
Ducks become rigid bodies on a 2-D side-scrolling course of swinging, spinning and collapsing obstacles, simulated with a deterministic physics library. Items and pickups are replaced by the course.
- Loop: start, three or four obstacle sections, finish; last two across lose.
- Visual identity: body comedy: tumbling, pile-ups, ducks knocked off ledges (01 §B1, §B3).
- Spectator readability: obstacles explain themselves; fifteen bodies in a pile are hard to read on a tile (Fall Guys cut its field for this, 01 §B1).
- Pacing: set by course design; physics courses tend to let a clear leader escape unless sections are built to re-bunch.
- Memorable moments: the strongest generator here; singular physical incidents nobody scripted.
- 52-week replayability: emergent variety within a course; needs modular sections assembled from the seed, or it becomes Fall Guys' "lack of variety" complaint.
- Zero-input suitability: complete; marble racing proves the format (01 §A1).
- Fairness and auditability: seeded determinism is achievable with Rapier, Box2D v3 or Jolt under rules this repo already follows, but it is rented from a third party, and every library upgrade changes engine output (01 §H2). Physical causes are visible, which helps perceived fairness (01 §A5). The balance levers behind today's drama numbers are replaced by geometry.
- Shield compatibility: fine; it still returns a full ranking.
- Host complexity: unchanged.
- Feasibility here: 8–14 person-weeks in 2-D (10–20 in 3-D with a new art pipeline). Replaces most of `race-core` (about 22,000 lines), the item AI, the DTRK track layout and the race canvas. Old races stay watchable from stored tracks.
- Maintenance: high: course content, physics tuning ("too stiff. Too polished" restarted a sequel, 01 §B3), version pinning.
- Browser performance: a few dozen 2-D bodies at 60 Hz in WASM is a small load (our inference, not measured); the call tile, not the laptop, is the limit.
- Originality: medium; it joins a known genre with our ducks in it.
- Team-culture fit: neutral until themed.

### C. Last duck standing (shrinking pond)
An arena that shrinks; ducks bump each other toward the edge; out means out.
- Loop: the first two ducks out are the week's losers; the last one in wins.
- Visual identity: one pond, closing ring, a crocodile at the edge.
- Spectator readability: everyone knows the rules on sight (01 §A3: Marbles Royale, Boom Bears).
- Pacing: the structural problem. The week's answer arrives first and the remaining time is about the winner. The suspense-optimal shape reveals the outcome last (01 §E1). Inverting it (ducks escape one by one, the last two left lose) turns it back into a race.
- Memorable moments: edge knock-outs, last-second saves.
- 52-week replayability: one dynamic; needs arena variants.
- Zero-input suitability: complete.
- Fairness and auditability: seeded and auditable if built in the owned engine, with a new 2-D motion model and no balance history. REVERSE and team cards map awkwardly onto elimination order.
- Shield compatibility: workable (elimination order is a ranking).
- Host complexity: unchanged.
- Feasibility here: 6–10 person-weeks; new simulation, canvas and track layout.
- Maintenance: medium.
- Browser performance: no concern.
- Originality: low; it is the genre's default second mode.
- Team-culture fit: neutral.

### D. Mini grand prix
Three heats of about 17 seconds on different stretches, points per heat, a table between heats; bottom two on points lose.
- Loop: heat, table, heat, table, final worth double.
- Visual identity: the river, three themes a week, a points table.
- Spectator readability: the losing question moves from the river to arithmetic on a table, which is the weakest surface on a call tile.
- Pacing: three short arcs. A table and a named final are proven packaging (01 §A1, §A3), but each heat has little time to build, and points can settle the losers before the final.
- Memorable moments: cross-heat comebacks; individually shallower incidents.
- 52-week replayability: good; three settings a week.
- Zero-input suitability: complete.
- Fairness and auditability: same engine, three seeds from one commitment; averaging over heats lowers the weight of any one incident, which is fairer and flatter.
- Shield compatibility: fine after a tie-break rule.
- Host complexity: higher; the race takes longer and has two pauses.
- Feasibility here: 4–7 person-weeks. The engine is reused; live streaming, resolve, predictions and replay all assume one race per week, and the database cannot take schema changes in compat mode.
- Maintenance: medium.
- Browser performance: no change.
- Originality: low (Marbles on Stream's Grand Prix mode).
- Team-culture fit: neutral; "sprint, sprint, release" theming is available.

### E. Hot-potato or boss-raid arena
Ducks mill in an arena while a boss throws bombs; a bomb passes on contact; whoever holds one when a fuse ends loses.
- Loop: two fuses (one at half time, one at the end), two losers.
- Visual identity: one focal object with a fuse; everything points at the holder.
- Spectator readability: perfect; the question is literally an object on screen.
- Pacing: an audience that expects last-second passes learns that the first fifty seconds mean nothing (the commitment problem, 01 §E1); late grabs were the named annoyance in the closest precedent (01 §B2).
- Memorable moments: last-second passes, every week, which is also the problem.
- 52-week replayability: weakest; one dynamic and no course.
- Zero-input suitability: complete.
- Fairness and auditability: seeded, but the audit trail is a list of passes; a result decided by the final contact is the purest "scam" moment (01 §A2).
- Shield compatibility: poor. Chaos cards, championship points and predictions need a full ranking, which this format does not produce without an invented rule.
- Host complexity: unchanged.
- Feasibility here: 6–10 person-weeks; new simulation and canvas, Season meta rework.
- Maintenance: medium.
- Browser performance: no concern.
- Originality: medium.
- Team-culture fit: good as an event (it is Ticket P0), thin as a whole game.

### F. Knockout gate (added from the research)
The river race with one more public rule: at a gate around 60 %, the front half of the field is declared safe; the losers come from the ducks still at risk at the finish. It could ship as a new Chaos card rather than a new game.
- Loop: race, gate fight, narrowed finish fight.
- Visual identity: a second line across the river; safe ducks greyed in the standings.
- Spectator readability: high; attention narrows as fewer are at risk (01 §C2, §C6, §D2, §D6).
- Pacing: two cut-line fights a race. "Sequential elimination" is one of the two suspense-optimal families (01 §E1). Cost: half the field has no stake in the last twenty seconds beyond the win, and half-way order is close to random (correlation 0.08), so the gate is a public coin flip.
- Memorable moments: a photo finish at the gate as well as at the line.
- 52-week replayability: on every race it would become a formula; as one card among eight it adds variety.
- Zero-input suitability: complete.
- Fairness and auditability: same engine; needs a recorded gate-crossing order.
- Shield compatibility: fine; it is a loser rule like the other cards.
- Host complexity: unchanged.
- Feasibility here: 1–2 person-weeks on top of A0 (an engine event for the gate order, a Chaos rule, a line on the canvas).
- Maintenance: low.
- Browser performance: no change.
- Originality: medium (Knockout Tour, track cycling's elimination race).
- Team-culture fit: good ("qua gate review").

## 2. Decision matrix

Scores are 1–5. Anchors: 5 = as good as the best comparable product in the research; 3 = adequate; 1 = fails for this product. Entertainment, memorable moments and visual potential are scored on what the concept can deliver if built well; the risk of not getting there is scored under feasibility, so it is not counted twice. One point on entertainment moves a total by 0.25, so differences under about 0.2 are noise.

| Criterion (weight) | A0 | A | B | C | D | E | F |
|---|---|---|---|---|---|---|---|
| Spectator entertainment (25) | 3 | 4 | 5 | 3 | 3 | 3 | 4 |
| Simplicity, accessibility (20) | 4 | 3 | 4 | 5 | 3 | 5 | 4 |
| Replayability (15) | 3 | 4 | 4 | 3 | 4 | 2 | 3 |
| Memorable moments (15) | 3 | 4 | 5 | 4 | 3 | 4 | 4 |
| Fairness, trust (10) | 5 | 4 | 3 | 3 | 4 | 3 | 4 |
| Visual, audio potential (5) | 3 | 4 | 5 | 4 | 3 | 4 | 3 |
| Feasibility (5) | 5 | 4 | 1 | 2 | 3 | 2 | 4 |
| Maintainability (5) | 5 | 3 | 2 | 3 | 3 | 3 | 4 |
| **Weighted total (of 5)** | **3.60** | **3.75** | **4.10** | **3.55** | **3.25** | **3.40** | **3.80** |

### Why each score

**Spectator entertainment.** A0 3: the zone and director lift a race that today hides its own story, but nothing new happens on the river. A 4: adds announced set pieces; they are sprite effects on a one-dimensional race, without bodies. B 5: body comedy and emergent pile-ups are the best-evidenced source of watchable chaos (01 §A1, §A7, §B1). C 3: strong closing tension, with the week's answer revealed first. D 3: proven packaging, shallow heats. E 3: one perfect focal object, and only the last seconds matter. F 4: two cut-line fights; half the field loses its stake.

**Simplicity.** A0 4: one question on screen; items and cards still go unexplained. A 3: six more rules, two of which reverse the meaning of position. B 4: obstacles need no words; crowds blur. C 5 and E 5: understood on sight. D 3: the answer lives in a points table. F 4: one extra line.

**Replayability.** A0 3: looks like 2026. A 4: ten kinds, though the old four dominate. B 4: emergent variety, if sections are modular. C 3: one dynamic. D 4: three settings a week. E 2: one dynamic, no course. F 3 as a permanent rule.

**Memorable moments.** A0 3: photo finishes and a report. A 4: named incidents with the team's vocabulary. B 5: unscripted physical incidents. C 4: edge knock-outs. D 3: thinner incidents. E 4: last-second passes. F 4: a second photo finish.

**Fairness and trust.** A0 5: nothing in the engine changes and the proof becomes visible. A 4: same machinery; swap and rewind invite "rigged". B 3: third-party determinism, lost balance levers, no drama history. C 3: new model, no history, awkward cards. D 4: same engine. E 3: decided by the last contact; no ranking. F 4: same engine; a visible coin flip at the gate.

**Visual and audio potential.** B 5: bodies and collisions. A 4, C 4, E 4: strong set pieces. A0 3, D 3, F 3: the existing look with overlays.

**Feasibility.** A0 5: canvas only. A 4: in progress; one risky kind. F 4: small engine and rule change. D 3: server orchestration. C 2, E 2: new simulations. B 1: replaces the engine, the canvas and the balance.

**Maintainability.** A0 5. F 4. A 3: six kinds forever. C 3, D 3, E 3. B 2: course content plus a pinned physics library whose every upgrade is an engine-output change.

## 3. Sensitivity

The other weights are scaled so the total stays 100.

| Weights | A0 | A | B | C | D | E | F | Winner |
|---|---|---|---|---|---|---|---|---|
| As in the brief | 3.60 | 3.75 | 4.10 | 3.55 | 3.25 | 3.40 | 3.80 | B |
| Entertainment 35 | 3.52 | 3.78 | 4.22 | 3.48 | 3.22 | 3.35 | 3.83 | B, by more |
| Feasibility 15 | 3.75 | 3.78 | 3.77 | 3.39 | 3.22 | 3.25 | 3.82 | F, A, B and A0 within 0.07: no winner |
| Feasibility 15 and maintainability 15 | 3.91 | 3.69 | 3.52 | 3.32 | 3.19 | 3.20 | 3.84 | A0, then F |
| Brief's weights, B delivering entertainment 4 and visual 4 | 3.60 | 3.75 | 3.80 | 3.55 | 3.25 | 3.40 | 3.80 | B and F tie, A 0.05 behind |

Readings:
- **Does the winner change with entertainment at 35?** No. B's lead grows from 0.30 to 0.39.
- **Does it change with feasibility at 15?** Yes, into a four-way tie. A draws level with B at a feasibility weight of 15.
- A never wins a row outright. It is never far behind either: its place is "best concept that is still the same game with new things happening in it".
- A0 beats A once feasibility and maintenance together reach about 20 % of the weight (10 each). That is the numerical form of the research finding that packaging matters more than mechanics (01 §A1, §A11).
- B's win depends on its entertainment score being 5. The makers of the genre say that level is hard to reach (01 §B3). At 4 it ties.

## 4. Outcome architectures

| | (i) Fully emergent physics | (ii) Seeded deterministic simulation | (iii) Pick the outcome, then animate | (iv) Hybrids |
|---|---|---|---|---|
| What it is | The result is whatever a real or non-reproducible simulation does once (marble runs; a physics game on the host's machine) | The result is a pure function of a committed config and seed; every machine computes the same race | A random draw fixes the order; the animation is chosen or steered to match | A seeded simulation with a cosmetic layer; or a server simulation with approximate clients; or a seed mixed with a public beacon |
| Trust | High when everyone watches the same physical thing; depends on the equipment being honest (the key-fob case, 01 §A1) | High if the commitment is visible and the rules are public; nobody can see a hash, so it has to be shown | Legal and normal when the draw is random and the animation does not mislead; the near-miss is the regulated abuse (01 §H6) | Depends on which part decides; a cosmetic layer is safe if it can never change the order |
| Auditability | Video only; cannot be re-run | Complete: re-simulate from the seed and compare digests | Only the draw can be audited; the race proves nothing | As (ii) for the deciding part; a beacon removes the "operator chose the seed" gap (01 §H5) |
| Replay | A recording | Stored tracks, plus re-simulation for the same build (01 §H4) | Replay the chosen animation | As (ii) |
| Entertainment | Highest ceiling; real incidents | Authored drama with real consequences; as good as the simulation is rich | Drama is decoration, and viewers are told so ("The scene changes the look, never the winner", 01 §A10) | Adds harmless spectacle on top of (ii) |
| Examples | Jelle's Marble Runs | This product; Trackmania validation replays | AhaSlides duck race; regulated virtual racing | This product's rare visual encounters |

**What the product uses and why.** Architecture (ii), with a cosmetic layer from (iv): rare encounters and themes are seeded by the race id and cannot touch the order (contract §2, rule 4). The reasons: a colleague carries the result, so "nothing is chosen first and animated afterwards" is the claim that matters; the race can be re-run and its digest compared; and stored tracks let the engine change without breaking old races (audit §4). Three caveats:

1. The claim is invisible today. No page shows the commitment or calls the verify functions (audit §4). Until one does, the audience cannot tell (ii) from (iii).
2. The operator picks the seed at lock time. A commitment proves the seed was not changed, not that it was not chosen among many (01 §H5). A future public beacon round mixed into the seed closes this; it is the one hybrid worth adding.
3. Concept B can stay in (ii) only while native and browser physics agree bit for bit. If that ever failed, the fallback would be "the server decides and the browser shows an approximation", which is (iii) with its near-miss problem: a duck visibly ahead on screen that the server says lost.

Architecture (i) is not available to a browser product that must be verifiable afterwards. Architecture (iii) would be cheaper than everything here and would discard the product's main difference from a commodity picker.

## 5. Verdict

**Is the evolved river race still the right call for 2027? Yes, with conditions.**

Reasons that sit outside the matrix:
- The owner's brief is a constraint, not a criterion: the same game, with new events and mechanics. B, C and E are different games.
- The calendar. The first Monday of 2027 is 4 January. A is in progress; B is two to three months of work before a first race, with no balance history.
- Continuity of trust. A keeps the seeded engine, the frozen digests, the drama metrics and the replay model that make the result defensible. B restarts all four.
- The team's vocabulary. Ticket P0 and Rollback Production are this team's jokes; no other concept has that.

What the matrix and the research say against the choice, stated plainly:
- A is not the most entertaining concept on the list. A physics course has a higher ceiling for spectacle and for memorable moments, and the evidence for body comedy is stronger than the evidence for any of the six new events.
- A's advantage over doing only the presentation work (A0) is one point of entertainment and one of replayability, bought with a point each of simplicity and fairness and two of maintainability. Two of the six kinds (swap, rewind) have evidence against them (`02-design-insights.md` §4.3, §4.4).
- The single best-supported item in the whole 2027 plan, the danger zone, belongs to A0.

Conditions that follow:
1. Build in the order A0, then the four best-supported kinds (crocodile, ticket, tentacle, Mother Duck), then decide on the swap and the rewind from measurements.
2. Borrow B's strength without its cost: give every event a physical cause on screen (contact, reach, a visible band of river) and put the comedy in the ducks' bodies through tumble and squash animation driven by sim events. Hits should look large and cost little (01 §B5).
3. Treat F as a Chaos-card candidate for mid-2027. It scores level with A, costs 1–2 person-weeks and combines with A.
4. Prototype B during 2027, in `/dev/race-lab`, as a decision input for 2028: one obstacle section with a deterministic 2-D physics library. Measure two things: whether native and WASM digests match across the CI matrix, and whether the team prefers its footage to the river race in a blind side-by-side. If both are yes, the matrix says 2028 should be B.
