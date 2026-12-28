# ĐUA DZỊT 2027 — design insights

Date: 2026-12-28. Twenty principles drawn from the audit (`00-current-product-audit.md`) and the research (`01-research-and-references.md`), each checked against the contract (`06-race-mechanics.md`). Section 4 lists where the contract may be wrong and what would settle each point.

**Conventions.** "01 §C3" points at an entry in the research file. Drama figures are from `docs/balance/S3.17.md`. Arithmetic marked "ours" uses the contract's starting numbers and one assumption: the mid event is drawn first and the late event from the late-slot kinds minus that one. Decisions: **Keep** (the contract is right), **Change**, **Add** (missing from the contract), **Owner** (a choice the evidence does not make). Notes on unreleased code describe the working tree on 2026-12-28 (`components/racing/race-director.ts`, `src/race/danger-zone.ts`), which may change.

## 1. Verdict by contract element

| Contract element | Verdict | Principles |
|---|---|---|
| Two events a race, announced 2.5 s ahead, none started after about 89 % | Keep | 6, 7, 8 |
| `CROCODILE` | Keep the idea; key it on the gap, not on rank | 3, 9 |
| `TICKET_P0` | Keep: best-supported new kind. Size the penalty from a sweep | 5, 9 |
| `QUACKEN` | Keep; give each grabbed duck a tell before the fling or slam | 4, 5, 9 |
| `MOTHER_DUCK` | Mid slot only, or 2 s | 8 |
| `UFO` | Change: name the pairs during the warning and bound the swap | 4, 5 |
| `ROLLBACK` | Weakest of the six. Build last; raise its weight or schedule it; consider holding it back | 10, 11, 12 |
| Ten kinds live from the first race | Change: decide the premiere, do not leave it to weights | 10, 11, 12 |
| Danger zone | Keep: the most important item. Quiet early, loud late; settle the Shield question | 1, 2, 13, 17 |
| Race director | Keep. Causal inputs only; baseline test against a static wide shot | 2, 14, 15, 16 |
| Slow motion on the deciding finish | Keep at its current size (about a second); add a photo still at the cut | 16 |
| Incident report and awards | Keep. Accuracy first; one screen; real Scar recipients | 18 |
| Rare visual encounters | Keep; pool the odds | 20 |
| Fairness rules 1–5 | Keep. Add: show the commitment, a verify link and streak odds | 3, 19 |

## 2. Numbers used below (ours unless marked)

| Quantity | Value |
|---|---|
| Appearances per year, 52 races: FLASH_FLOOD, WHIRLPOOL, GUST | 16.6 each |
| CROCODILE / BREAD_RAIN / MOTHER_DUCK | 15.1 / 14.1 / 8.6 |
| TICKET_P0 / QUACKEN / UFO / ROLLBACK | 6.2 / 5.2 / 3.6 / 1.6 |
| Share of the 104 yearly event slots filled by the four S3.17 kinds | 62 % |
| Races with no new kind at all | 33 % |
| Races with one of the four rule-breaking kinds (ticket, tentacle, swap, rewind) | 32 % |
| Chance ROLLBACK never appears in a year at weight 3 / 5 / 7 | 20.5 % / 7.3 % / 2.7 % |
| Late-slot weight that speeds up the back of the field (FLASH 20, BREAD 15, CROC 17) | 52 of 100 |
| TICKET_P0 blow: 2.0 s at × 0.25 | 1.5 s lost; the holder gains at most 0.6 s first |
| QUACKEN: flung duck against slammed duck after 1.5 s | 2.3 s apart |
| CROCODILE: gain of the bottom two on third-last over 3.5 s | about 0.25–0.5 s |
| ROLLBACK: warning 2.5 s + event 1.0 s, rewinding 3.0 s | the field ends 0.5 s before the announcement; the race runs about 4 s longer |
| Median first-to-last spread at the finish (S3.17) | 2.27 s |
| Last at 75 % / 90 % finishes last (S3.17) | 20.3 % / 41.4 % |
| Order correlation with the finish at 50 / 75 / 90 % (S3.17) | 0.08 / 0.27 / 0.63 |
| Leader at 25 % / 50 % wins, 8 ducks, chance 12.5 % (S3.17) | 11.8 % / 19.6 % |
| NORMAL card, pure chance: one of last week's two losers loses again (8 / 10 / 12 / 15 ducks) | 46 % / 38 % / 32 % / 26 % |
| Same assumptions: expected three-in-a-row losing runs a year | 6.2 / 4.0 / 2.8 / 1.8 |

## 3. Principles

### On-screen story

**1. Keep one question on screen: who is "làm dzịt" this week.**
Evidence: a 36-second clip that is mostly waiting on one open question passed 78 million views (01 §A9). A game must show "who is winning" or it is hard to watch (01 §A11); here that reads "who is losing now". Nintendo and track cycling build whole formats on the fight at the cut (01 §C2, §D6). Today nothing on the canvas marks who is losing (audit §3).
Decision: **Keep** the danger zone, and treat it as the first deliverable. **Change** its loudness over time: early position predicts almost nothing (last at 75 % finishes last 20.3 % of the time; order correlation at half-way is 0.08), so before the late warning show the cut as a line and from then on name the ducks. This is our inference from the drama numbers, not a sourced rule.

**2. Show the present; never leak the known result.**
Evidence: a spoiler is "information that prematurely collapses the desired game suspense" (01 §A11). The marble commentator is not told results and records one take (01 §A1). F1's own technology lead says graphics "mustn't ruin the jeopardy" (01 §D2). The engine is deterministic, so a browser that holds the config can know the finish at the start.
Decision: **Add** a rule to contract section 2: every overlay, camera move and sound depends only on ticks already played. One exception exists in the working tree: `decidingPlan` reads the final ranks to move the camera 1.6 s before the deciding crossing and to slow it down. Either write that exception into the contract or derive the same moment causally (the tracker already knows when one more finish settles the losing set). The causal version also behaves the same in snapshot playback, which has no future to read (audit §8.7).

**3. A catch-up effect must be named at the moment it acts.**
Evidence: Salty Bet's automatic "upset modifier" was "poorly received due to not being explained" (01 §A2). Soren Johnson: "transparency is the antidote to suspicion and distrust" (01 §C3). Ultimate Chicken Horse shipped a named comeback bonus shown on the results screen and it tested "overwhelmingly positive" (01 §B4).
Decision: **Keep** fairness rule 2. **Add**: the banner states the rule in a pictogram and a few words (a sentence does not survive a call tile, 01 §H7), and the incident report itemises what each event did to each duck named in it.

**4. Telegraph the targets, not only the kind.**
Evidence: Fall Guys requires a hazard's path to be readable or it "feels unfair" (01 §B1). Hitchcock: the bomb the audience can see is minutes of suspense; the one it cannot is seconds of surprise (01 §E4). Sid Meier: "Whenever something random happens to the player, paranoia sets in" (01 §E4).
Decision: **Change.** The 2.5 s warning names the kind. Targets appear only when the event starts: `QUACKEN` applies × 1.9 or × 0.35 on the same tick as the `FLING`/`SLAM` beat, so a grabbed duck has no tell at all; `UFO` gives 1.4 s between `ABDUCT` and `SWAP`. Draw the targets at the warning tick and emit the beats then, or add a grab phase of 0.5–0.8 s to `QUACKEN` before the multiplier applies. Both are engine changes, cheap before S3.18 is frozen and a version bump afterwards.

### Mechanics

**5. Spread variance is welcome; one drawn target that decides the result is not.**
Evidence: Riot kept readable, spread variance and cut effects that were "random and fight-deciding" (01 §A7). Camel Up's reversals are loved where the cause is contact, the randomiser is visible and any camel can be hit (01 §A5). The only precedent for a swap, Chance Time, is a staged ritual with mostly small outcomes and is removed under Pro Rules (01 §C4). Wholesale instant changes are the category players reject even when the maths is equivalent (01 §C3).
Decision: `TICKET_P0` **Keep** (it passes on contact). `GUST` and `QUACKEN` **Keep** (spread over many ducks); choosing the tentacle's victims by a visible band of river rather than a hidden draw would make the cause visible. `UFO` **Change**: reveal each pair during the warning, and bound what a swap can move (pairs within a few ranks, or a cap on the progress exchanged).

**6. Late effects are incremental and keyed on distance; rule-breakers stay in the middle.**
Evidence: the hit just before the line is the standing complaint in racing games (01 §C1). Pure removes its modifiers over the last 20 % of a race (01 §C3). Against that, closeness holds an audience only late (01 §E2), and S3.17's late events are why no-lead-change-after-75 % fell from 39.2 % to 26.8 %.
Decision: **Keep** rule 3 and the mid-only placement of ticket, tentacle, swap and rewind. The contract and the racing-AI evidence pull in different directions on whether anything should act inside the last fifth; the measurement in §4.6 decides.

**7. Size every hit against the field spread, and scale it by position.**
Evidence: Mario Kart DS's Lightning lasted up to eight seconds for first and almost nothing for last; Mario Kart World cut it to three (01 §C1). Late grabs in "holder loses" rounds were the named annoyance in Fall Guys (01 §B2).
Decision: **Change** (tuning). A ticket blow costs 1.5 s and a tentacle separates two grabbed ducks by 2.3 s; the median gap between first and last at the finish is 2.27 s. These are mid-race hits and later catch-up compresses them, so they may be fine, but nobody knows until `docs/balance/S3.18.md` reports it. A fuse must be visible on the holder for the whole six seconds (Hot Bob-omb swells and reddens, 01 §B2).

**8. Few twists; a stretch where nothing can change costs suspense.**
Evidence: in the suspense-optimal policy uncertainty declines steadily, twists get "larger but less likely" and their expected number stays small; flat periods are a real cost (01 §E1). Suspense, not surprise, is what held Twitch viewers (01 §E2). The audience rebelled when Twitch Plays Pokémon was made orderly (01 §A6). For the other side: a build-up, peak, relax rhythm is deliberate pacing in Left 4 Dead (01 §G1).
Decision: two events a race, **Keep**. `MOTHER_DUCK` **Change**: 3.0 s with every gap frozen is 5 % of the race with no change in anyone's prospects. As a mid-race breather it is defensible; in the late slot it stops the race just when closeness pays. Make it mid-only, or cut it to 2 s.

**9. Help keyed on rank creates a worst seat.**
Evidence: Mario Kart 8 keys items on distance from the front, and the analysis in 01 §C1 explains why; `FLASH_FLOOD` already does this.
Decision: **Change** `CROCODILE`. Last place gets × 1.14 and second-last × 1.07, recomputed each tick. Under the NORMAL card those two ducks both lose, so "last place keeps changing hands" changes nothing; the consequence falls on the third-last duck, which gets no boost, is not shown as a target and can be passed by 0.25–0.5 s. Key the panic on distance from the crocodile and show the crocodile's reach on screen.

**10. A kind has to be seen often enough to be learned.**
Evidence: in-jokes need recurrence (01 §A6); an unexplained moment turns viewers into bystanders (01 §A11); add-on rules that do nothing "feel like a sad, fiddly waste of time" (01 §A5).
Decision: **Change.** At weight 3 `ROLLBACK` appears 1.6 times a year and one year in five never. Raise it to 5–7 or guarantee it once a season. `UFO` at 3.6 a year is acceptable. The four S3.17 kinds still fill 62 % of the year's slots, so most weeks will look like 2026 unless the canvas work lands.

**11. Do not leave the premiere to the weights.**
Evidence: ours. A third of races contain no new kind, and the first mid event of 2027 has a 48 % chance of being an old one. The owner's brief is that the new edition should hit.
Decision: **Add** a public "featured event" field in the race config for chosen weeks. The config is committed before the race and applies to every duck, so rules 1 and 4 hold. The alternative with the same effect is to stagger: launch with crocodile, ticket, tentacle and Mother Duck, and release the swap and the rewind later in the year as announced patches. Variety slows the fade of novelty (01 §G3).

**12. Every kind is a recurring cost; spend the engine risk in order of evidence.**
Evidence: Blaseball ended over "the amount of work it takes to keep Blaseball true to itself" (01 §A4). Landfall keeps many unit kinds cheap by running one shared core with small behaviours (01 §A7). `ROLLBACK` is the one kind that breaks the engine's monotone-progress assumption, which boost gates, pickups and projectile sweeps rely on (audit §8.7).
Decision: **Change** the build order to crocodile, ticket, tentacle, Mother Duck, swap, rewind, with a go/no-go on the last two after the first four are measured. The evidence would support shipping four; six is the lead's call.

### Direction

**13. Design for a small, compressed, 7.5–30 fps picture.**
Evidence: Teams screen sharing adapts between 1.875 and 30 fps and defaults to favouring resolution over motion (01 §H7). Essential information must not rest on colour, and red reads as dark to many colour-blind viewers (01 §D9). Fall Guys cut its player count for readability (01 §B1).
Decision: **Add** to contract section 2: danger is marked by shape, outline and label; beats last at least 300–500 ms; the result and the key moments are also carried by sound and by a panel; the host instructions say to share with motion optimisation and to invite people to open the link. Today's leaderboard shows 12 rows and the field can be 15 (audit §3).

**14. The camera is the main lever, and a bad director is worse than none.**
Evidence: the observer and commentator have "the most influence on the audience" (01 §A11). Every chat-entered racer puts a human on the camera (01 §A3). The F1 feed shows both failure modes: it held a static front while the last points place changed in a corner window, and it sat on ninth while the lead changed (01 §D1). Nesky's first rule: do not use a dynamic camera unless needed (01 §D5).
Decision: **Keep** the director. **Add** an acceptance test: run the stored races through the director and through a static wide shot, and count how many changes of the losing set and of the lead happened outside the frame. Ship the director only where it beats the wide shot. Blizzard keeps the same kind of harness for its highlight picker (01 §D8).

**15. Lock on a story and release it on a hard test.**
Evidence: "Stay on this" (01 §D1); the first fight keeps the camera until it resolves (01 §D3); human editors hold a shot 6.4 s on average, and 3.7 s looked inexperienced (01 §D4); "a frag is a frag" is what a director without consequence scoring looks like (01 §D3).
Decision: **Change.** The contract says the camera goes to the cut line "once the front of the field is safe". The working tree moves there by leader progress, from 10 % to 45 %. At 45 % nothing is safe: the leader at half-way wins 19.6 % of the time, and race wins count toward the championship. Use the whole field until the late warning, then the cut line. Because first and last finish a median 2.27 s apart, frame the finish line itself for the last seconds, so the winner's crossing and the deciding crossing happen in one shot. Score event shots by whether they touch the losing set or the lead.

**16. Slow motion is for order at the line, and it must be short.**
Evidence: slow motion raises perceived intent (01 §D7), which matters when the ducks are colleagues. A result that is shown and then taken back costs the reaction (01 §D7). Photo-finish practice is a composed still read against a line (01 §C7), and 23.3 % of races end with last place decided by under 150 ms.
Decision: **Keep.** The working tree slows only around the deciding crossing (0.55 s before, 0.2 s after, at 0.3 speed for a photo finish), which adds about one second by our estimate: short enough that the delay evidence does not apply. **Add** a "PHOTO" still with a line at the cut, held for a beat after the result. Never slow a collision.

### After the race, and trust

**17. The danger zone has to agree with who actually gets the Scar.**
Evidence: under Luật rừng a Shield passes the Scar to the next unshielded duck, so the ducks the Chaos card names are not always the ducks who pay (audit §5, §8.6). The working tree's zone is aware of the card and not of Shields. Shield choices are fixed before the race but shown to others only afterwards.
Decision: **Owner.** Either reveal Shields when the race starts and let the zone show Scar recipients, or keep them secret, label the zone as race position ("về chót"), and stage the Shield reveal as a second beat after the finish. The suspense model favours a final reveal (01 §E1); the review-delay evidence warns that a reaction taken back costs more than it gives (01 §D7). No source settles this for a rule the players already know.

**18. Supply facts and let the room write the story; accuracy outranks wit.**
Evidence: the marble makers "check everything really well" because fans treat it as sport (01 §A1); Salty Bet's ironic crowd used fact bots constantly (01 §A2); a Blaseball fan wanted statistics, not fiction (01 §A4); Overwatch dropped medals as "too arbitrary" and found "almost no one was looking at" end cards (01 §D8); bonus awards that change the winner are the divisive kind (01 §D8).
Decision: **Keep** "every line is something that happened". **Add**: (a) the report names the server's Scar recipients, not the canvas's raw losers; (b) `src/race/danger-zone.ts` re-implements the Chaos rules that live in `crates/race-core/src/chaos.rs`, so pin the two together with shared fixtures; (c) one screen, three awards at most, each with its evidence and a replay timestamp; (d) season records ("most places gained in the last ten seconds") computed from stored tracks (01 §A8). Slow-motion bias argues for neutral verbs: "bumped", not "shoved".

**19. Make the procedure visible, and publish the streak odds.**
Evidence: pickers answer "can it be rigged?" up front and one ships a verification tool (01 §A10). Marble fans audited a three-time champion and found a key fob (01 §A1). A hash commitment proves the seed was not changed, not that it was not chosen (01 §H5). The commitment and the two verify functions exist and no page shows them (audit §4).
Decision: **Add** (no engine change): show the commitment before the start and a "verify this race" link after it. Put the chance figures in the rules: with ten ducks and the NORMAL card, one of last week's two losers loses again in 38 % of weeks, and a three-week losing run is expected about four times a year by chance alone. Mixing a future public beacon round into the seed closes the choosing gap for an estimated 1–2 person-weeks; that is optional.

**20. Scale effects to consequence; keep the weird things harmless and visible.**
Evidence: medium and high juice beat both none and extreme, and amplified feedback lowered motivation in a large pre-registered study (01 §F2). A violation is funny when it is benign, and a leader's misfortune is funnier than a struggler's (01 §F1). Hits should look large and cost little (01 §B5). A 1 % weekly event is seen in only 41 % of years (01 §G3).
Decision: **Add** three effect tiers: full treatment (hit stop, shake, sound) only when the losing set or the lead changes; medium for river events; minimal for routine item use. Rare visual encounters **Keep**, with a combined chance of 15–25 % a race or a schedule, or most of the art is never seen.

## 4. Where the contract may be wrong

Ordered by how much a wrong call would cost. Each ends with the measurement that would settle it.

**4.1 The budget goes to mechanics, and the evidence says the packaging matters more.**
The marble league's own maker would not watch the bare footage (01 §A1). A commodity duck-race picker already animates lead changes over a pre-drawn result (01 §A10). The canvas items (danger zone, director, report, trust display) carry no engine risk and affect every race; six kinds carry all the engine risk and a third of races show none of them.
Settles it: nothing to measure. It is an ordering rule: if time runs short, cut kinds before canvas work.

**4.2 Six new kinds at once is more than the evidence supports.**
Each is seen 1.6 to 15 times a year, for a few seconds, by people who see one race a week. Each adds a rule to learn (01 §A11) and a permanent maintenance line (01 §A4).
Settles it: show each warning banner cold to three or four people outside the team and ask what is about to happen; a kind that needs explaining is not ready. On the engineering side, count the places in `race-core` that each kind touches.

**4.3 `ROLLBACK` has no precedent and the worst cost-to-effect ratio.**
No watched competition rewinds the field (01 §C5). It does not re-roll anything, so it is not unfair, but for 3.5 s what the room watches will not count, and the legendary incidents in comparable cases were irreversible (01 §A6). As specified it returns the field to 0.5 s before its own announcement, so it mostly erases its own warning period. It is the only kind that moves ducks backwards through gates, pickups and hazards.
Settles it: from `race-cli balance drama`, the rank correlation just before the warning against just after the rewind (if it is near 1 the event is spectacle only and could be drawn by the canvas over a pause), the change in race length, and fuzz invariants for gate and pickup crossings. After its first live appearance, ask the room one question: did that feel fair?

**4.4 `UFO` is the class of randomness a major studio removed.**
A drawn pair, no contact, instant, able to move a duck from safe to losing.
Settles it: a counterfactual run. Re-simulate the same seed with the event's effect disabled and count how often the losing set differs. Calibrate against a placebo (a one-tick nudge of 0.1 % on one duck), because close races amplify any change. Do this for every kind; it gives each one a "decided the result" rate that can go in the balance write-up and, in plain words, in the rules.

**4.5 The ticket and the tentacle are as large as the whole field.**
See principle 7.
Settles it: P(the duck that held the blown ticket ends in the losing set) and P(a slammed duck does), against the base rate (25 % for 8 ducks under NORMAL). A sweep over the penalty length and the two multipliers picks the numbers.

**4.6 Catch-up may already be at its ceiling.**
Under S3.17 the leader at 25 % wins 11.8 %, below chance, and half-way order has a 0.08 correlation with the finish. The S3.17 write-up rejected a stronger tuning for exactly this reason. S3.18 puts 52 % of late-slot weight on speeding up the back, adds the crocodile to the mid slot and keeps the whirlpool on the top three. If the first forty seconds carry no information, they are decoration, and an audience that expects late reversals stops believing early clues (01 §E1).
Settles it: the S3.18 drama run must report the same table as S3.17. Treat a fall in the 75 % correlation (0.27) or in the leader-at-25 % win rate as a regression, not as extra drama. Also report how often the losing set changes in the last 5 s while a late event is active.

**4.7 Naming who is losing for a whole minute is untested.**
No audience data exists for any danger graphic (01 §D6). The evidence on public rankings is about effort and ability (01 §E5) and may not transfer, but most ducks shown in the zone early will not lose, and the zone will change hands often.
Settles it: from stored races, count the distinct ducks shown in the zone per race, the changes per phase and the share of zone time that went to ducks who did not lose. Then ask the team after three races whether the zone should be louder, quieter or off. The hold times in the working tree (350 ms, 1,100 ms during an event) are the knobs.

**4.8 The danger zone and the Scar can disagree.**
See principle 17. This needs an owner decision before the zone ships, because the two options lead to different screens.

**4.9 The director can hide the thing that mattered.**
Leaving the front early hides the win; a director that knows the result behaves differently in the three playback modes.
Settles it: the harness in principle 14, run per playback mode. The numbers to report are off-screen lead changes, off-screen changes of the losing set, and shots shorter than a chosen minimum.

**4.10 Trust is missing from the contract.**
Fairness rules 1–5 are about the engine. Nothing in section 2 shows the audience any of it, and the operator still picks the seed.
Settles it: a decision, not a measurement. The cost is a few days of interface work, plus 1–2 person-weeks if the beacon is wanted.

## 5. What the evidence supports in the contract as written

- Keeping the river race. Identity, a table and a schedule around an uncontrolled race are what hold comparable audiences (01 §A1, §A2), and the product already has them.
- Putting human participation before the start and none during (01 §A8, §A10). No fake agency (01 §E4).
- Announced, public, seeded events with identical rules for every duck (01 §C3).
- The contact-passed ticket (01 §A5, §B2) and field-wide variance (01 §A7).
- Keeping the wildest kinds in the middle of the race (01 §C1, §C3).
- A result that comes out of the simulation and a stored track per race (01 §H4, §H6).
- Rare surprises that cannot touch the result (01 §A4).
- An incident report built only from recorded events (01 §A1, §A2, §G2).
