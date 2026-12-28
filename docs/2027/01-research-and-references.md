# ĐUA DZỊT 2027 — research and references

Date: 2026-12-28. Five parallel research passes (spectator games; physics comedy and racing design; broadcast direction; suspense, humour and rare events; browser technology) opened about 260 web pages. This file keeps the references that bear on a design decision.

**How to read it**

- Tags: **[F]** the page was opened and the claim was on it; **[D]** a PDF read directly as full text; **[S]** seen only in a search snippet; **[U]** unverified. Dates are publication dates.
- "Says" is what the source states, paraphrased. Short quotes come from [D] sources or were returned as verbatim by the page reader; re-check the wording before reusing a quote elsewhere. Four load-bearing pages (Pure's rubber-band taper, Riot's randomness notes, the 2026 F1 feed criticism, the 2026 VAR survey) were fetched a second time and matched.
- "Inference" is ours. Person-week figures are our estimates, not sourced.
- "The contract" is `docs/2027/06-race-mechanics.md`.

## A. Things people watch with little or no input

### A1. Jelle's Marble Runs (Marble League, Marbula One)
Sources: Guardian interview with Dion Bakker, 2020-06-01 [F] <https://uk.finance.yahoo.com/news/run-lack-sport-drives-fans-152249238.html>; Greg Woods interview, Little Village, 2025-12-05 [F] <https://littlevillagemag.com/peak-iowa-greg-woods-marble-racing/>; Front Office Sports, 2020-03-18 [F] <https://frontofficesports.com/article/marble-racing-league-jelle/>; R. Olson's data analysis, 2020-05-24 [F] <https://www.randalolson.com/2020/05/24/a-data-driven-look-at-marble-racing/>; VICE, 2016-05-05 [F] <https://www.vice.com/en/article/inside-the-hypnotic-world-of-youtube-marble-racers>; Wikipedia [F] <https://en.wikipedia.org/wiki/Jelle%27s_Marble_Runs>.
- Says: positions are decided purely by chance. Bakker says he would not watch the footage if he were not involved, and that the makers must "check everything really well" because fans treat it as a real sport. Woods commentates in one take, is not told results in advance and prepares statistics from the fan wiki. Packaging: named teams, standings, qualifying, a relegation round, marble spectators. Olson found some marbles consistently fast in one season and notes it may be noise. Fans found that a three-time champion was a plastic key fob; a published relegation rule was not always applied (Wikipedia).
- Entertaining / suspense: identity and a table around an uncontrolled race; "somebody could come out of nowhere". Wears thin: footage without packaging (the maker's own view). Zero input: complete.
- Transfers: the closest analogue to this product. Budget for identity, standings, accurate statistics and a straight-faced presentation; a director that reacts and never foreshadows. Avoid: publishing a rule and not applying it; any persistent winner or loser will be audited. Cost: data work on the stored event stream, low.

### A2. Salty Bet (AI-vs-AI fights, play-money betting)
Sources: Summerley and McDonald, "Perceived Foolishness", Games and Culture, 2024 [D] <https://repository.falmouth.ac.uk/5481/1/summerley-mcdonald-2024-perceived-foolishness-how-does-the-saltybet-community-construct-ai-vs-ai-spectatorship.pdf>; PC Gamer, 2013-08-25 [F] <https://www.pcgamer.com/salty-bet-1/>; PC Gamer, 2019-10-03 [F] <https://www.pcgamer.com/here-is-your-semi-regular-reminder-that-salty-bet-is-still-awesome>.
- Says [D]: about 400 average viewers for years, a betting phase before each fight "every 5 minutes or so" that builds "a regular routine and rhythm". Close matches and reversals excite most. "Scam" is the chat's word for an unfair-feeling result. An automatic "upset modifier" that adjusted health by odds "was controversial and poorly received due to not being explained when first implemented". Broken characters are part of the fun; repeated degenerate behaviour "does get boring". With no commentator the chat does the narrating. Viewers still used bots constantly to get facts.
- Transfers: a small stable group on a rhythm, predictions before the start, upsets as the content, facts on demand. Avoid: any catch-up mechanic that acts without being named on screen. Here the money is fake and the fighters are not people; in this product a colleague carries the result, so "scam" arrives without irony. Cost: none for rendering; a rule line on screen when a catch-up effect fires.

### A3. Chat-entered auto racers and battlers
Sources: Marbles on Stream store page (released 2018-03-28) [F] <https://store.steampowered.com/app/1170970/Marbles_on_Stream/>; MLH organiser guide [F] <https://guide.mlh.com/overview/event-types/digital-events/additional-mini-events/marble-races>; Nitro: Stream Racing docs [F] <https://captaintv.gitbook.io/nitro-stream-racing>; Tubefilter, 2023-01-25 [F] <https://www.tubefilter.com/2023/01/25/nitro-stream-racing-game-ludwig-quarter-jade-northern-lion-loaded/>; Race Day Rampage [F] <https://store.steampowered.com/app/2025330>; Stream Racer [F] <https://store.steampowered.com/app/1333410/Stream_Racer/>; Boom Bears on Stream [F] <https://store.steampowered.com/app/1878970>; Stream Raiders description [F] <https://lutris.net/games/stream-raiders>.
- Says: viewers join with a chat command and get a named marble or car; movement is automatic. The MLH guide calls Marbles "not skill-based at all" and tells the host to move the camera, commentate, run about three races and call the last one the final. Nitro: the streamer "controls the in-game race camera"; viewers trigger "banana storms and lightning tornados". Race Day Rampage makes the host a "Race Director" who fires traps. Boom Bears auto-enters the previous champion. Stream Raiders runs battles at 30-minute intervals beside other content. Marbles answers sameness with modes (Race, Grand Prix, a last-one-rolling Royale), a map builder and community maps.
- Not found: any developer account of why these work, or retention data. Review counts are small (55 to 1,869).
- Transfers: the genre reaches for big named hazards and a human on the camera; none relies on a static wide shot. Avoid: equipment that changes outcomes (Nitro) in a race with real losers; a content treadmill of modes. Cost: named hazards are cheap to draw and each one is an engine change with a version bump.

### A4. Blaseball (2020–2023)
Sources: Game Developer, 2023-06-05 [F] <https://www.gamedeveloper.com/business/-i-blaseball-i-to-shut-down-after-layoffs-at-developer-the-game-band>; PC Gamer, 2023-06-02 [F] <https://www.pcgamer.com/blaseball-the-bizarre-beautiful-sports-gambling-horror-sim-is-ending-forever/>; Inverse developer interview, 2021-03-01 [F] <https://www.inverse.com/input/gaming/drop-everything-youre-doing-play-some-blaseball>; SYFY WIRE, 2020-11-06 [F] <https://www.syfy.com/syfy-wire/blaseball-video-game-baseball-fan-art-simulation>; fan review, 2023-01-13 [F] <https://30-30.club/2023/01/13/friday-starter-blaseball-is-back-and-samer-than-ever/>.
- Says: a simulated league with weekly seasons, permanent absurd events (players incinerated) and fan-written lore. The shutdown statement cites "the amount of work it takes to keep Blaseball true to itself". The team spent hours a day in writers' meetings and was repeatedly overtaken by fan choices. A returning fan wanted a detailed stats view more than new fiction.
- Entertaining: permanence, adoption of named entities, a weekly rhythm. Wears thin: for the makers, not the audience. Zero input during games.
- Transfers: supply facts and let the room write the story. Avoid: every bespoke event kind is a recurring cost (balance, art, sound, telegraph, report line, replay support, rules text). This is the strongest evidence against adding six kinds at once. Cost: rendering was trivial; operations killed it.

### A5. Camel Up (Spiel des Jahres 2014; second edition 2018)
Sources: jury page [F] <https://www.spiel-des-jahres.de/spiele/camel-up/>; Tabletop Gaming review, 2019-04-25 [F] <https://www.tabletopgaming.co.uk/?p=1546>; Meeple Mountain, 2022-08-25 [F] <https://www.meeplemountain.com/articles/games-we-love-camel-up-second-edition/>; GeekDad, 2019-01-13 [F] <https://geekdad.com/2019/01/ready-set-dromedary-a-camel-up-review/>.
- Says: camels that share a space stack and the lower one carries the rest; the second edition adds two "crazy camels" that run backwards and can carry a leader to the back. The jury praises a wild race in which all ages "hope, fear and laugh". Reviewers call the reversals "brilliant chaos"; one says add-on modules that do nothing "feel like a sad, fiddly waste of time". The backward camels are optional. No designer diary was found.
- Inference: the best precedent for large reversals in a race nobody steers. They are accepted under five conditions: the cause is physical contact on the table; the randomiser is visible and ceremonial (one die at a time); any camel can be affected; the swings are the thing being bet on; the wildest rule is optional.
- Transfers: contact-driven effects (the Ticket P0 pass) have the Camel Up property. Avoid: a drawn pair swapped with no contact meets none of the first three conditions. Cost: contact pairs already exist in `sim/collisions.rs`.

### A6. Twitch Plays Pokémon (2014)
Sources: Game Informer, 2014-03-12 [F] <https://gameinformer.com/b/features/archive/2014/03/12/exploring-the-created-mythos-of-twitch-plays-pokemon.aspx>; Wikipedia [F] <https://en.wikipedia.org/wiki/Twitch_Plays_Pok%C3%A9mon>; The Loadout, 2021-06-30 [F] <https://www.theloadout.com/twitch/plays-pokemon-retrospective>.
- Says: accidents became named myths ("Bloody Sunday", "Lord Helix"). The order-imposing "democracy" mode was protested. The creator picked a game in which progress is hard to prevent.
- Transfers: named, permanent, linkable incidents; recurrence is what makes in-jokes, which argues for kinds seen often. Avoid (by analogy only): mechanisms that undo what just happened; the legendary incidents were irreversible.

### A7. Auto-battlers: Teamfight Tactics, Super Auto Pets, Totally Accurate Battle Simulator
Sources: Riot, "Rise of the Elements Learnings", 2020-02-28 [F, re-checked] <https://teamfighttactics.leagueoflegends.com/en-au/news/dev/dev-tft-rise-of-the-elements-learnings/>; Super Auto Pets developer post, 2021-04-29 [F] <https://itch.io/t/1355958/super-auto-pets-chill-online-auto-battler>; Landfall interview, Game Developer, 2018-10-15 [F] <https://www.gamedeveloper.com/design/how-landfall-games-finds-the-fun-in-physics-engines>.
- Says: Riot's principle is to "keep random effects in positive and controlled spaces"; effects that were "random and fight-deciding" and single-target effects that "end up feeling like dice rolls" were cut, while spread, readable variance was kept. Landfall: all units run "the same code"; "If everyone doesn't take the game so seriously we can have a lot more fun".
- Transfers: variance spread over many ducks (GUST, QUACKEN on a third of the field) is the kept class; a single drawn target that decides the result (UFO) is the cut class. Landfall's licence for randomness depends on nothing being at stake, which is not true here. Cost: choosing targets spatially instead of by draw is a design choice, not extra code.

### A8. Machine competitions and zero-player games
Sources: TCEC on Wikipedia [F] <https://en.wikipedia.org/wiki/Top_Chess_Engine_Championship>; organiser report, 2022-04-21 [F] <https://www.chessdom.com/stockfish-wins-tcec-season-22-sets-records/>; Battlesnake show recap, 2020-11-15 [F] <https://docs.battlesnake.com/blog/2020/11/15/snake-pit-live--recap---nov-7--2020>; Björk and Juul, "Zero-Player Games", 2012 [F] <https://www.jesperjuul.net/text/zeroplayergames/>.
- Says: broadcasts of faceless contestants lean on structure (league, cup, final), records and after-the-fact explanation; engines are banned for cloning. Björk and Juul name "setup-only" games among zero-player types.
- Transfers: computed records give awards a reason to exist; put all human participation before the start. Weak evidence: these audiences are enthusiasts of the subject.

### A9. Short simulation videos
Sources: Tubefilter creator interview, 2021-05-06 [F] <https://www.tubefilter.com/?p=158090>; Daily Dot, 2015-06-01 [F] <https://dailydot.com/marble-run-youtube-videos>; kottke.org, 2024-11-14 [F] <https://kottke.org/24/11/0045638-ive-seen-a-lot-of>.
- Says: a 36-second marble clip, 20–25 seconds of which is waiting for one ball to drop, passed 78 million views; the creator calls the wait "a hook, plain and simple".
- Transfers: one open question kept on screen can carry a clip of this length. Ours is "who are the last two?". Not found: credible writing on 2023–2025 "escape the ring" videos (search results were generated pages).

### A10. Office and classroom pickers
Sources: AhaSlides duck race [F] <https://ahaslides.com/features/duck-race/>; Wheel of Names FAQ [F] <https://wheelofnames.com/faq>; Online Stopwatch duck race [F] <https://www.online-stopwatch.com/duck-race/>; Jackbox audience design, 2015-06-30 [F] <https://blog.playstation.com/2015/06/30/quiplash-new-party-game-expands-audience-participation-to-10000/>.
- Says: AhaSlides: "The winner is drawn at random"; ducks ride surges and get grabbed by seagulls "so the lead keeps changing"; "The scene changes the look, never the winner"; default length 15 seconds. Wheel of Names says it cannot be rigged, ships a verification tool and explains that repeat results are more common than intuition expects.
- Not found: any source that tests a race against a wheel.
- Transfers: a commodity competitor already animates lead changes over a pre-drawn result, so animation variety is not the differentiator; a result that comes out of the simulation, and can be checked, is. Publish the expected rate of back-to-back losers. Cost: a "verify this race" link uses data already stored.

### A11. Spectator theory: "Starcraft from the Stands"
Source: Cheung and Huang, CHI 2011 [D] <https://jeffhuang.com/final_starcraftspectator_chi11.pdf>.
- Says: the commentator "(along with the observer-cameraman) is the person who has the most influence on the audience". Games "need to reveal enough information for the spectator to know what is going on, who is winning". A spoiler is "information that prematurely collapses the desired game suspense"; one viewer covered the progress bar. Even plain descriptive commentary raises enjoyment.
- Transfers: the director and the danger zone are the main lever, not decoration; a bad director is worse than none. Overlays must show the present only. Each new event kind makes part of the room an "uninformed bystander" until learned.

## B. Chaotic physics comedy

### B1. Fall Guys
Sources: Mediatonic design post, 2021-02-05 [F] <https://fallguys.com/news/behind-the-beans-the-story-of-snowball-survival>; Joe Walsh interview, Game Developer, 2020-10-20 [F] <https://www.gamedeveloper.com/design/q-a-designing-for-seasons-in-bumbling-platform-royale-i-fall-guys-i->; Game Informer review, 2020-08-07 [F] <https://www.gameinformer.com/review/fall-guys-ultimate-knockout/fall-guys-ultimate-knockout-review-ridiculous-revelry>; Wikipedia [F] <https://en.wikipedia.org/wiki/Fall_Guys>.
- Says: level pillars include "80% Skill, 20% Chaos", "A Million Slapstick Moments" and "It's Only Over When It's Over". A hazard's path must be readable or it feels unfair. The pitch of 100 players was cut to 60 because crowds "stopped being readable or fun". Walsh: lose the ragdoll and "you lose the comedy". Reviews: "A lack of variety is the greatest weakness"; team rounds with no agency and last-second defeats frustrate. No Mediatonic GDC talk was found.
- Entertaining: bodies unsuited to the task, pile-ups, plans failing in public. Suspense: late "am I going to make it" moments by design. Wears thin: after hours of play; at one 57 s race a week a year is under an hour of footage (our arithmetic), so readability binds before variety.
- Transfers: tumble, squash and bad landings as presentation driven by sim events. Avoid: hidden steering of outcomes; wide-shot chaos with every duck reacting at once. Cost: low, animation only.

### B2. "Whoever holds it when the timer ends"
Sources: PC Gamer on Fall Guys patch notes, 2020-08-20 [F] <https://www.pcgamer.com/fall-guys-patch-notes/>; Hot Bob-omb, Super Mario Wiki [F] <https://www.mariowiki.com/Hot_Bob-omb>; TheSixthAxis review, 2020-08-07 [F] <https://www.thesixthaxis.com/2020/08/07/fall-guys-review-ps4-pc/>.
- Says: both tail rounds had their timers cut from 2:00 to 1:30; late grabs and last-second defeats are singled out as an annoyance. Hot Bob-omb swells and reddens as it nears detonation.
- Transfers: the direct precedent for Ticket P0. Keep a visible fuse on the holder; keep detonation away from the finish (the contract does: mid slot only). Avoid: a penalty that ignores position. No source sizes the penalty; it needs a simulation sweep.

### B3. Gang Beasts, Party Animals, Human: Fall Flat
Sources: Boneloaf interview, bit-tech, 2014-05-06 [F] <https://bit-tech.net/reviews/gaming/pc/interview-gang-beasts/1/>; MCV, 2021-04-08 [F] <https://www.mcvuk.com/?p=215072>; Party Animals interview, 2020-07-07 [F] <https://goombastomp.com/party-animals-interview/>; Human Fall Flat founder interview, Game Developer, 2026-07-22 [F] <https://www.gamedeveloper.com/production/-human-fall-flat-2-is-cancelled-we-are-making-human-fall-flat-3-no-brakes-games-founder-looks-back-on-a-defining-decade>.
- Says: Gang Beasts can be understood "after watching just a few seconds"; flat placeholder colours stayed because people liked them; "a big part of the fun is coming back after your opponent thinks he's been victorious". Human Fall Flat's sequel was restarted because its physics came out "too stiff. Too polished".
- Transfers: readable silhouettes with an obvious facing; a named "escape" beat when a duck leaves the danger zone; keep wobble. These sources say nothing about fairness. Cost: art direction.

### B4. Ultimate Chicken Horse
Sources: Clever Endeavour blog, 2015-10-29 [F] <https://www.cleverendeavourgames.com/blog/2015/11/5/dont-fear-game-design-change>; Road to the IGF, 2017-01-27 [F] <https://www.gamedeveloper.com/design/road-to-the-igf-clever-endeavour-games-i-ultimate-chicken-horse-i->; Wikipedia [F] <https://en.wikipedia.org/wiki/Ultimate_Chicken_Horse>.
- Says: if nobody or everybody reaches the goal, nobody scores. Four months before release the scoring was replaced because trailing players "couldn't catch up"; a named comeback bonus shown on the results screen tested "overwhelmingly positive".
- Transfers: catch-up that is named and itemised on the results screen; a round that does not separate players carries no information (relevant to MOTHER_DUCK). Cost: low.

### B5. Wreckfest and Duck Game (weak: reviews and encyclopedias only)
Sources: PC Gamer review, 2018-06-19 [F] <https://www.pcgamer.com/wreckfest-review/>; Duck Game, Wikipedia [F] <https://en.wikipedia.org/wiki/Duck_Game>.
- Says: Wreckfest's damage is spectacular and barely affects handling; derby chaos is hard to follow. Duck Game has a dedicated quack button.
- Transfers: hits should look large and cost little; state-triggered quacks are free expression.

## C. Racing design

### C1. Mario Kart: items by distance, position-scaled penalties, the Blue Shell
Sources: MK8 item probability tables [F] <https://www.mariowiki.com/Mario_Kart_8_item_probability_distributions>; Lightning [F] <https://www.mariowiki.com/Lightning>; Spiny Shell [F] <https://www.mariowiki.com/Spiny_Shell_(blue)>; Yabuki on the Blue Shell, Game Developer, 2017-07-24 [F] <https://www.gamedeveloper.com/design/-sometimes-life-isn-t-fair-i-mario-kart-i-director-defends-blue-shell-game-design>; Blue shell, Wikipedia [F] <https://en.wikipedia.org/wiki/Blue_shell>; Source Gaming analysis, 2024-11-25 [F] <https://sourcegaming.info/2024/11/25/holism-the-items-in-mario-karts-wacky-races/>; MK8 Deluxe 3.0.0 notes, 2023-11-08 [F] <https://nintendoeverything.com/mario-kart-8-deluxe-update-out-now-version-3-0-0-patch-notes/>.
- Says: in MK8 the item table is chosen by distance from the front runner, not rank. Lightning in Mario Kart DS shrank first place for up to eight seconds and last place for almost none; in Mario Kart World it lasts no more than three seconds. Mario Kart Wii locked Lightning out for thirty seconds at the start and between uses. Yabuki: without the Blue Shell "it feels like something's missing"; "Sometimes life isn't fair". Konno's 2011 rationale ("everyone was in it until the end") is known only through Wikipedia's citation of Kotaku [U: the Kotaku page would not load]. A hit just before the finish is the standing complaint.
- Transfers: key catch-up on distance (FLASH_FLOOD does); scale a field-wide hit by position; lock big effects out of the start and space them. Nintendo's trend is toward shorter, weaker hits. Avoid: rank-only help, which makes second-last the worst seat. The Blue Shell denies a win; our events can assign a loss, so "life isn't fair" is a weaker defence. Cost: trivial.

### C2. Mario Kart World: Knockout Tour and 24 racers
Sources: Nintendo "Ask the Developer" vol. 18, 2025-05-21, ch. 1 [F] <https://www.nintendo.com/en-gb/News/2025/May/Ask-the-Developer-Vol-18-Mario-Kart-World-Chapter-1-2832687.html> and ch. 4 [F] <https://www.nintendo.com/en-gb/News/2025/May/Ask-the-Developer-Vol-18-Mario-Kart-World-Chapter-4-2832777.html>; Knockout Tour [F] <https://www.mariowiki.com/Knockout_Tour>.
- Says: the bottom four are cut at each of six checkpoints. Developers: it is fun "to see the other person's expression when you hit them"; "That look of mild despair."
- Transfers: a first-party flagship mode built on the fight at the cut line supports the danger zone. Not found: how its HUD marks the cut.

### C3. Rubber-banding
Sources: Soren Johnson, 2009-09-14 [F] <https://www.gamedeveloper.com/game-platforms/analysis-game-ai-our-cheatin-hearts>; Jimenez (Black Rock), "The Pure Advantage", 2009-02-03 [F, re-checked] <https://www.gamedeveloper.com/design/the-pure-advantage-advanced-racing-game-ai>; Dave Mark, 2010-06-02 [F] <https://www.gamedeveloper.com/design/rubber-banding-as-a-design-requirement>; Birla, 2015-03-02 [F] <https://www.gamedeveloper.com/design/the-value-of-rubber-banding-an-engagement-driver->.
- Says: Johnson: explicit catch-up rules are more palatable than hidden ones; "transparency is the antidote to suspicion and distrust"; small incremental bonuses pass, instant wholesale grants feel different; "When the question is one of fairness, the player is always right." Jimenez: classic rubber-banding fails because "everything is decided by how they perform at the end"; Pure reduces the maximum modifier "in that last 20% of the race so that it is 0 at the end". Gerling et al. (CHI 2014) on hidden versus explicit balancing is [S] only.
- Transfers: the S3.17 events are the explicit, incremental kind. A shipped studio removed adjustments from the last fifth of a race; for us that is about the last 11 s. Avoid: instant wholesale reversals (UFO, ROLLBACK) are the category Johnson says players reject even when the maths is equivalent.

### C4. Position swaps: Mario Party's Chance Time
Sources: Chance Time [F] <https://www.mariowiki.com/Chance_Time>; VICE essay, 2024-10-16 [F] <https://www.vice.com/en/article/the-devil-of-mario-party-a-lifelong-tale-of-impossible-luck/>.
- Says: three visible blocks pick giver, receiver and what moves; outcomes range from 10 coins to "swap all Stars". Super Mario Party Jamboree (2024) removes Chance Time spaces under Pro Rules. The folklore is comebacks and "broken friendships".
- Not found: any racing game with a "two racers trade places" item.
- Transfers: a swap is accepted as a staged ritual with mostly small outcomes and an off switch. Stage UFO (name both ducks before the swap) and bound it. Cost: the sim side is small; the staging is the work.

### C5. Rewind
Sources: Turn 10 interview on Forza 3, 2009-09-25 [F] <https://www.gamedeveloper.com/business/racing-evolution-i-forza-3-i-and-the-changing-driving-sim>; TheSixthAxis, 2009-10-06 [F] <https://www.thesixthaxis.com/2009/10/06/why-rewind-is-the-best-thing-to-happen-to-racers/>.
- Says: every rewind found is an optional assist one player uses on their own car. Not found: any watched competition that rewinds the whole field.
- Inference: ROLLBACK has no precedent. In the contract it does not re-roll anything (the seed and RNG streams continue), so it is not a second draw; the risk is perceptual: 2.5 s of warning plus the rewind is time in which what the room sees does not count. See D7 for the nearest spectator evidence. Cost: the highest of the six (position history, crossing logic, canvas handling).

### C6. Trackmania
Sources: Cup of the Day rules [F] <https://doc.trackmania.com/play/how-to-play-cotd/>; PC Gamer on replay-based cheating findings, 2021-05-25 [F] <https://www.pcgamer.com/cheating-allegations-catch-up-with-some-of-trackmanias-fastest-drivers/>.
- Says: a knockout cuts 4, then 2, then 1 per round as the field shrinks. Stored replays let investigators prove runs were made in slow motion.
- Transfers: attention narrows as fewer are at risk; inspectable records settle disputes.

### C7. Photo finishes
Sources: Omega at Paris 2024 [F] <https://swatchgroup.com/en/swatch-group/innovation-powerhouse/internet-things/omega-new-technology-paris-2024>; British Horseracing Authority, 2026-07-18 [F] <https://www.britishhorseracing.com/blog-calling-the-correct-result-in-a-close-finish/>; Wikipedia [F] <https://en.wikipedia.org/wiki/Photo_finish>; CBS News on the 2024 men's 100 m, 2024-08-04 [F] <https://www.cbsnews.com/news/noah-lyles-wins-gold-photo-finish-100-meter-sprint-paris-olympics/>.
- Says: a slit camera records only the line, so the horizontal axis is time. BHA: "every race is a dead heat until you have evidence that it is not." The 2024 100 m was decided by 0.005 s and the announcers did not know who had won.
- Transfers: 23.3 % of our races have a photo finish for last place (`docs/balance/S3.17.md`). A composed still with a line at the cut is cheap and uses exact finish times the engine already has. See D7 on how long to hold the result. Not found: how any video game presents a close finish.

## D. Direction and broadcast presentation

### D1. Formula 1 world feed
Sources: Motorsport Broadcasting on the director's desk audio, 2018-08-18 [F] <https://motorsportbroadcasting.com/2018/08/18/stay-on-this-stay-on-this-the-split-second-decisions-behind-formula-1s-television-direction/>; Motor Sport Magazine, 2026-07-23 [F, re-checked] <https://www.motorsportmagazine.com/articles/single-seaters/f1/is-f1s-world-tv-feed-missing-too-much-of-the-action-in-2026/>; PlanetF1 shot count, 2025-10-11 [F] <https://www.planetf1.com/news/f1-girlfriend-obsession-what-singapore-gp-coverage-actually-reveals>; Autosport, 2025-11-04 [F] <https://www.autosport.com/f1/news/f1-defends-broadcasts-following-criticism-from-drivers-and-fans/10773294/>.
- Says: the director names one story and holds it ("Stay on this"), cuts to a shot before the action arrives and re-establishes the order after a disruption. Spa 2026: a double pass for the last point was shown only in a small window while the main picture held a static gap at the front. Las Vegas 2025: the feed was on a fight for ninth when the lead changed in the pits.
- Transfers: both errors are documented. Leave a group only when a hard test says it is decided; give an off-camera change at a line that matters a guaranteed replay. Avoid picture-in-picture on a call tile. Cost: a phase state machine and a few comparisons per tick.

### D2. Outcome graphics against jeopardy
Sources: Motorsport.com with Rob Smedley, 2021-09-19 [F] <https://www.motorsport.com/f1/news/conflicts-f1-tv-graphics-push-aws/6571889/>; Motor Sport Magazine, 2021-10-14 [F] <https://www.motorsportmagazine.com/articles/single-seaters/f1/formula-1s-tv-graphic-balancing-act>; Autosport on 2016 elimination qualifying, 2016-03-18 [F] <https://www.autosport.com/f1/news/no-leeway-for-drivers-stymied-by-red-flags-in-new-f1-qualifying-4992701/4992701/>.
- Says: Smedley: "We mustn't ruin the jeopardy of the sport"; predictive graphics are criticised, graphics that explain what happened sit better. In 2016 knocked-out names were greyed and a second clock counted down each elimination segment.
- Transfers: the danger zone must be a present-tense state, never a probability or projection. Grey out ducks that have finished safely.

### D3. Esports observers and auto-directors
Sources: LCK observer interview, 2020-08-25 [F] <https://www.invenglobal.com/articles/12061/interview-meet-jonnastrong-the-main-observer-of-the-lck-an-observer-is-like-a-cameraman-plus-director>; VICE on Counter-Strike observing, 2015-05-14 [F] <https://www.vice.com/en/article/nzemyd/the-eyes-of-counter-strike>; Overwatch spectator changes, 2017-10-26 [F] <https://www.invenglobal.com/articles/3325/jeff-kaplan-addresses-the-spectator-issue-in-overwatch-responds-with-team-uniforms-top-down-map-and-more>; GIST automatic observer, 2022-11-25 [F] <https://techxplore.com/news/2022-11-intelligent-esports.html>.
- Says: the observer's first rule is viewer comfort; avoid rapid screen changes; the first fight keeps the camera until it resolves; go wide for two simultaneous fights. A professional on Counter-Strike's auto-director: "To the auto-director a frag is a frag." Overwatch's fixes: identity by light and dark palettes, a top-down map, a smoothed automatic camera.
- Transfers: score events by consequence (does it change the bottom two or the lead?), not by type; a lock with a release condition, not a re-evaluated maximum. Not found: developer talks on "drama" scoring or racing replay cameras.

### D4. Automated sports production
Sources: Vanherle et al., CVMP 2021 [F] <https://ar5iv.labs.arxiv.org/html/2208.05213>; IEEE Spectrum on Chen and Carr, 2015-01-08 [F] <https://spectrum.ieee.org/robot-cameras-taping-basketball>; Disney Research, 2013 [F] <https://la.disneyresearch.com/publication/computational-sports-broadcasting-automated-director-assistance-for-live-sports/>; Pixellot, 2022-03-14 (vendor) [F] <https://www.pixellot.tv/?p=63823>.
- Says: cameras that follow the ball's current position are jerky and late; working systems predict or buffer. In Vanherle's study human editors averaged 6.4 s a shot and the automatic system 3.7 s, which read as inexperienced; any two humans agreed only 45–55 % of the time; with no valid target the system goes wide.
- Transfers: a minimum shot of about 6 s gives 4–6 director states in a race; optimise for "nothing important was off screen". Cost: smoothing, a shot timer and a short look-ahead; medium.

### D5. Camera craft
Sources: Itay Keren, "Scroll Back", 2015-05-11 [F] <https://www.gamedeveloper.com/design/scroll-back-the-theory-and-practice-of-cameras-in-side-scrollers>; Nesky's "50 Game Camera Mistakes" via a translation, 2015-12-04 [F] <https://habr.com/en/post/272401>; trauma-based shake recipe [F] <https://kidscancode.org/godot_recipes/3.x/2d/screen_shake/>.
- Says: Keren names position-averaging, zoom-to-fit, camera-window (deadzone), forward focus and cue focus; sudden speed or direction changes cause discomfort. Nesky: do not use a dynamic camera unless needed; give competing rules priorities; keep landmarks in frame; anticipate. Shake as a decaying "trauma" value, squared. Eiserloh's own slides would not load [U].
- Transfers: today's camera is position-averaging (`00-current-product-audit.md` section 3). The director is zoom-to-fit over a subset with a deadzone, forward room, no rotation, small shake. Test a static wide shot as the baseline to beat.

### D6. Selling the back of the field; lines in the world
Sources: track cycling elimination race, 2021-12-01 (sponsored) [F] <https://www.tntsports.co.uk/cycling-track/uci-track-champions-league/2021-2022/the-elimination-race-the-tracks-new-blockbuster_sto8650950/story.shtml>; world-record line, Sports Illustrated, 2016-08-13 [F] <https://www.si.com/olympics/2016/08/13/nbc-sports-olympics-coverage-world-record-line-katie-ledecky>; NBC Kentucky Derby graphics, 2014-05-02 [F] <https://www.sportsvideo.org/2014/05/02/smt-back-behind-the-curtain-for-nbcs-derby-ticker-leaderboard-and-graphics/>; kyotei basics [F] <https://boatrace.jp/extent/common/en/about/>.
- Says: the elimination race is "made for television": the last rider across is out. The swimming record line "adds another layer of context and suspense". The Derby broadcast uses a live leaderboard, a track map and distance markers; pointer arrows only in replays. Kyotei has six colour-coded boats and is often decided at the first turn (Wikipedia).
- Transfers: draw the cut as a line across the river plus a short "bottom three" strip and remaining distance. Frame six or fewer ducks in any close shot. Not found: audience data for any danger graphic; how F1, cycling or NASCAR draw theirs.

### D7. Slow motion and review delay
Sources: Caruso, Burns and Converse, PNAS 2016 [F] <https://pmc.ncbi.nlm.nih.gov/articles/PMC4995977>; Spitz et al. 2018 via press release [F] <https://www.eurekalert.org/news-releases/865313>; Football Supporters' Association survey, RTÉ, 2026-03-30 [F, re-checked] <https://www.rte.ie/sport/soccer/2026/0330/1565836-survey-reveals-three-quarters-of-fans-oppose-use-of-var>; Kolbinger and Knopp, PLoS ONE 2020 [F] <https://pmc.ncbi.nlm.nih.gov/articles/PMC7725346>.
- Says: slow motion makes an action look more intentional (77.3 % against 86.2 % in one study); showing both speeds reduces but does not remove the bias. In a self-selected survey of nearly 8,000 fans, over 90 % say VAR removed the spontaneous joy of celebrating and over 93 % support instant goal-line technology. Tweets about VAR incidents were 76.2 % negative.
- Transfers: slow motion only for order at the line, never for contact between colleagues' ducks; result first, replay second; neutral verbs in the report. Limits: VAR is a slow review of a human decision; the transfer is the mechanism (a committed reaction taken back), not the size.

### D8. Automatic highlights and awards
Sources: Overwatch Play of the Game, 2016-05-31 [F] <https://gamedeveloper.com/design/designing-and-improving-i-overwatch-i-s-play-of-the-game-highlights>; Sniper Elite killcam, 2018-03-15 [F] <https://mcvuk.com/?p=23739>; Blizzard removing medals, 2022 [F] <https://overwatch.blizzard.com/en-us/news/23857518/initializing-systems-updating-competitive-play-for-overwatch-2/>; end cards, Dexerto, 2023-03-16 [F] <https://dexerto.com/overwatch/overwatch-devs-want-post-game-match-cards-to-be-more-meaningful-in-ow2-2088661>; Bonus Star [F] <https://www.mariowiki.com/Bonus_Star>.
- Says: "it's a really hard problem to have a computer figure out what is cool"; Blizzard keeps tools to replay a match through the algorithm. Medals were removed as "too arbitrary"; "almost no one was looking at" end cards. Mario Party's random bonus stars can change the winner; Jamboree's Pro Rules announce the one bonus star in advance.
- Transfers: score highlights in named categories and include time since the last special shot; build a harness that runs stored races through the director. Awards must change nothing and show their evidence. Anything after the result gets skipped: one screen, a few seconds.

### D9. Readability on small, compressed screens
Sources: Game Accessibility Guidelines [F] <https://gameaccessibilityguidelines.com/ensure-no-essential-information-is-conveyed-by-a-fixed-colour-alone/>; Okabe and Ito, Color Universal Design [F] <https://jfly.uni-koeln.de/color/>; Android TV design guidance [F] <https://developer.android.com/design/ui/tv/guides/foundations/design-for-tv>.
- Says: never carry essential information by colour alone; red looks dark to many colour-blind viewers; label elements directly; design TV interfaces for a 3 m viewing distance with little text.
- Transfers: mark danger by shape, outline and label, with orange or vermilion as back-up, not a red glow. Not found: a minimum size for a video-call tile; test by shrinking a recording.

## E. Suspense, uncertainty and fairness

### E1. Ely, Frankel and Kamenica, "Suspense and Surprise" (JPE 2015)
Source [D]: <https://cufe-courses.github.io/CUFE_Courses/%E8%AF%BE%E7%A8%8B%E8%B5%84%E6%96%99/%E5%8D%9A%E5%BC%88%E8%AE%BA%EF%BC%88wqz%EF%BC%89/%E9%98%85%E8%AF%BB%E6%96%87%E7%8C%AE/AA_2015_Suspense%20and%20Surprise.pdf> (course mirror); abstract [F] <https://ideas.repec.org/a/ucp/jpolec/doi10.1086-677350.html>.
- Says: "A period has more suspense if the variance of the next period's beliefs is greater. A period has more surprise if the current belief is further from the last period's belief." The suspense-optimal policy reveals the outcome only at the end, lets uncertainty decline steadily and uses plot twists that "become larger but less likely" as time passes; the expected number of twists stays small. With many outcomes, "alive till the end" is one optimal family. If the audience expects a last-page reversal, "they will not believe any early clues". Utility is concave, so a dead stretch is a real cost. The paper states no optimal number of twists.
- Transfers: two telegraphed events, the second later, fit the shape. Common large reversals would make early positions meaningless. MOTHER_DUCK is a stretch of near-zero suspense. Cost: a "residual uncertainty over progress" curve from `race-cli balance drama` output, hours.

### E2. Field evidence
Sources: Simonov, Ursu and Zheng on Twitch, 2022 [D] <https://www.aeaweb.org/conference/2023/program/paper/faD2zhEA>; Kaplan, NBA dissertation chapter, 2021 [D] <https://escholarship.org/content/qt0f6263mf/qt0f6263mf.pdf?t=qxd2h8>; Flepp, Pawlowski and Richardson, arXiv, 2025-06-26 [F] <https://arxiv.org/html/2506.21253v1>; Bizzozero, Flepp and Franck, 2016 (abstract) [F] <https://ideas.repec.org/a/eee/jeborg/v130y2016icp47-63.html>; Buraimo et al., 2020 (abstract) [F] <https://ideas.repec.org/a/bla/ecinqu/v58y2020i2p881-896.html>.
- Says: Twitch: one standard deviation more suspense lowers the chance of leaving a stream by 0.27 points; no detectable effect of surprise. A rule change that helped the losing side raised suspense 6.3–7.6 % while moving the leader's round-win probability only from 58.1 % to 57.1 %, and made early rounds less informative. NBA: a closer score matters only late (0.6 % per point in the third quarter, 1.2 % in the fourth). Football: a 1 % rise in suspense goes with a 0.042 % rise in audience. Wimbledon and Premier League studies find both suspense and surprise matter, more so late (abstracts only; no effect sizes seen).
- Transfers: suspense is the consistent driver, surprise is not; a small catch-up nudge is enough; closeness pays late. These audiences can leave; ours cannot, so only directions transfer.

### E3. Outcome uncertainty and loss aversion
Sources: Coates, Humphreys and Zhou, 2014 (abstract) [F] <https://ideas.repec.org/a/bla/ecinqu/v52y2014i3p959-973.html>; Collins and Humphreys meta-analysis, 2022 (abstract) [F] <https://ideas.repec.org/a/sae/jospec/v23y2022i6p789-807.html>.
- Says: evidence for the classic "fans want uncertain outcomes" hypothesis is mixed; reference-dependent, loss-averse fans fit the data at least as well. Rottenberg 1956 and Szymanski 2003 were not opened [U].
- Transfers: balance on paper is not the source of interest; each viewer's stake is "my duck is not in the last two", which is where loss aversion puts the emotion.

### E4. How randomness is perceived
Sources: Sid Meier at GDC 2010, reported 2010-03-12 [F] <https://www.gamedeveloper.com/game-platforms/gdc-sid-meier-s-lessons-on-gamer-psychology>; Hitchcock's bomb, 2023-12-20 [F] <https://www.futilitycloset.com/2023/12/20/hitchcocks-bomb-theory/>; Klusowski, Small and Simmons, Psychological Science 2021 [D] <https://faculty.wharton.upenn.edu/wp-content/uploads/2016/11/36-Klusowski-Small-Simmons-2021.pdf>; Bolton, Brandts and Ockenfels, 2005 (abstract) [F] <https://ideas.repec.org/a/ecj/econjl/v115y2005i506p1054-1076.html>.
- Says: Meier: "Whenever something random happens to the player, paranoia sets in." Hitchcock: an unannounced bomb is seconds of surprise, a shown bomb is minutes of suspense. Seventeen experiments (N = 10,825) found choice does not reliably create an illusion of control. Fair procedure matters separately from fair outcome.
- Transfers: telegraph every event and its targets; do not add fake agency; make the procedure (seed, rules, record) visible when it matters.

### E5. Public ranking of people
Sources: Barankay field experiment, Knowledge at Wharton, 2010-08-18 [F] <https://knowledge.wharton.upenn.edu/podcast/knowledge-at-wharton-podcast/ranking-employees-why-comparing-workers-to-their-peers-can-often-backfire/>; UCLA summary of Hanus and Fox (2015) and others, 2018 [D] <https://www.smhp.psych.ucla.edu/pdfdocs/gamil.pdf>.
- Says: workers told their rank returned less often (42 % against 66 %) and produced less; a class voted out its leaderboard. All cases rank effort or ability.
- Transfers: a seeded race ranks neither, so say so loudly; a standing nobody can escape still sours. Not found: any study of naming who is losing in a live social game. The shaming risk of the danger zone is untested.

## F. Humour and juice

### F1. Why failure is funny
Sources: McGraw and Warren, Psychological Science 2010 [D] <https://leeds-faculty.colorado.edu/mcgrawp/pdf/mcgraw.warren.2010.pdf>; Scientific American Mind on schadenfreude, 2010-11-01 [F] <https://www.scientificamerican.com/article/their-pain-our-gain/>.
- Says: amusement comes from violations "simultaneously seen as benign"; distance and weak commitment make them benign. Pleasure at a rival's misfortune is stronger toward the envied and in groups; one study links it to later negative stereotyping.
- Transfers: a leader being slammed is funnier than the last duck being slammed; rotate who the joke is about. No source was found for the "rule of three" or for anticipation making a banana peel funnier [U].

### F2. Juice and its ceiling
Sources: "Juice It or Lose It", GDC Europe 2012 [F] <https://gdcvault.com/play/1016487/Juice-It-or-Lose>; "The Art of Screenshake" reported 2014-01-02 [F] <https://gamedeveloper.com/design/vlambeer-co-founder-shares-advice-on-building-better-action-games>; Kao 2020 via summary [F] <https://improbable.com/2020/06/01/the-effects-of-juiciness-in-an-action-rpg-new-study/>; Kao et al., CHI 2024 (abstract) [F] <https://spiral.imperial.ac.uk/entities/publication/253c32f5-d124-4a23-88b5-9aaaf114608d>; Lin et al., 2022 [D] <https://arxiv.org/pdf/2208.06155>.
- Says: medium and high juiciness beat both none and extreme. In a pre-registered study (N = 1,699) amplified feedback reduced motivation; curiosity under uncertain success was the strongest driver. Hit stop, coherent sound and camera control matter most for impact.
- Transfers: scale effects to consequence; full treatment only for events that change the bottom two. All of this was measured on players, not spectators.

## G. Pacing, rare events and variety

### G1. Left 4 Dead's AI Director
Source: Michael Booth, Valve, 2009 slides [D] <https://cdn.fastly.steamstatic.com/apps/valve/2009/ai_systems_of_l4d_mike_booth.pdf>.
- Says: fixed placement "removes suspense of not knowing what will happen next"; a few hand-made variants get memorised too. "Structured unpredictability": generators in frequency classes; build-up, peak, fade, relax; bosses are exempt from pacing.
- Transfers: weighted kinds in tiers are this pattern. The fixed two slots are what the room will memorise; the trigger ranges (36–54 %, 74–84 %) already jitter them.

### G2. Story from facts
Source: RimWorld design, Rock Paper Shotgun 2016 via a reader mirror [F] <https://hn.jakechampion.name/reader/https://www.rockpapershotgun.com/2016/08/12/how-rimworld-generates-great-stories>.
- Says: players read more story into events than the mechanics contain; names, a cast of about 12 and labelled relationships are the tools.
- Transfers: a factual incident report with real names is the right form. Not found: any study showing recaps or awards raise engagement.

### G3. Rare events
Sources: Minecraft's rarest title screen, 2015 [F] <http://www.guinnessworldrecords.com/world-records/384818-rarest-minecraft-title-screen>; Spelunky's eggplant run [F] <https://en.wikipedia.org/wiki/Eggplant_run>; Sheldon and Lyubomirsky, 2012 [D] <https://sonjalyubomirsky.com/wp-content/uploads/2024/07/Sheldon-Lyubomirsky-2012.pdf>; Zendle and Cairns, PLOS ONE 2018 [F] <https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0206767>.
- Says: famous rare events run at 0.01 % to 1/4096 because trials number in the millions. Positive feeling from a change fades over weeks; variety slows the fade. Loot-box concerns attach to paid random rewards.
- Inference (arithmetic): with one draw a week, a 1 % event appears at all in a year with probability 40.7 %, 3 % with 79.5 %, 5 % with 93.1 %. Rare visual encounters must be pooled (a combined 15–25 % a race) or scheduled, or their art is never seen. Staggering new kinds across the year spreads novelty.

## H. Browser technology and outcome architecture

### H1. Renderers
Sources: Phaser 4.0.0 changelog, 2026-04-10 [F] <https://raw.githubusercontent.com/phaserjs/phaser/HEAD/changelog/v4/4.0/CHANGELOG-v4.0.0.md>; Phaser 4.3.0 notes, 2026-12-10 [F] <https://github.com/phaserjs/phaser/releases/tag/v4.3.0>; PixiJS v8 launch, 2024-03-05 [F] <https://pixijs.com/blog/pixi-v8-launches>; three.js WebGPURenderer manual [F] <https://threejs.org/manual/pages/webgpurenderer>; gpuweb implementation status, 2026-10-02 [F] <https://github.com/gpuweb/gpuweb/wiki/Implementation-Status>.
- Says: Phaser 4 is released and still WebGL; 4.3.0 made camera-follow lerp frame-rate independent ("the camera tracked twice as fast on a 120Hz display"). PixiJS says WebGPU is not automatically faster for CPU-bound 2-D. three.js still calls its WebGPU renderer experimental. WebGPU is absent by default on Firefox for Linux and Intel Macs and on Safari before macOS 26.
- Transfers: the repo is already on Phaser 4.2.1 (`package.json`). The hand-rolled camera in `phaser-race-canvas.tsx` multiplies by fixed factors per frame (0.035, 0.045), which has the same refresh-rate dependence; director code must use elapsed time. No renderer change is needed for 8–15 ducks.

### H2. Deterministic rigid-body physics
Sources: Rapier determinism guide [F] <https://rapier.rs/docs/user_guides/rust/determinism/>; Rapier changelog (0.36.1, 2026-10-04) [F] <https://github.com/dimforge/rapier/blob/master/CHANGELOG.md>; Rapier issue 910 [F] <https://github.com/dimforge/rapier/issues/910>; Box2D "Determinism", 2024-08-27 [F] <https://box2d.org/posts/2024/08/determinism/>; Jolt documentation [F] <https://jrouwe.github.io/JoltPhysics/index.html>; Planck.js limitations [F] <https://unpkg.com/planck@1.4.2/docs/pages/limitations.md>.
- Says: Rapier, Box2D v3 and Jolt document cross-platform determinism under the conditions this engine already keeps (same build and call order, no FMA, own trig, no wide SIMD). Rapier fixed cross-platform and snapshot-restore divergences during 2026. Catto calls determinism "a brittle feature". Planck.js answers "no" on identical results across platforms.
- Transfers: a physics course is feasible in Rust, but the digest would then depend on third-party code and every library upgrade becomes an engine-output change. Our estimate: 8–14 person-weeks for a 2-D course; the balance levers behind the S3.17 drama numbers would be replaced by course geometry.

### H3. Determinism practice
Sources: Fiedler, "Fix Your Timestep!", 2004-06-10 [F] <https://gafferongames.com/post/fix_your_timestep/>; Dawson, "Floating-Point Determinism", 2013-07-16 [F] <https://randomascii.wordpress.com/2013/07/16/floating-point-determinism/>; Rust `f32` docs [F] <https://doc.rust-lang.org/std/primitive.f32.html>; WebAssembly nondeterminism notes [F] <https://github.com/WebAssembly/design/blob/main/Nondeterminism.md>.
- Says: basic IEEE operations are exactly rounded; transcendentals, FMA and NaN bit patterns are not portable. Rust marks `sin` as unspecified precision.
- Transfers: external confirmation of the engine's rules (`crates/race-core/src/lib.rs`). Never hash a float that can be NaN.

### H4. Replays
Sources: Shawn Hargreaves, "MotoGP: replays", 2009-03-20 [F] <https://www.shawnhargreaves.com/blog/motogp-replays.html>; Factorio staff on old replays, 2024-04 [F] <https://forums.factorio.com/viewtopic.php?p=608172>; Box2D "Replay", 2026-06-07 [F] <https://box2d.org/posts/2026/06/replay/>; Unreal replay system [F] <https://dev.epicgames.com/documentation/en-us/unreal-engine/using-the-replay-system-in-unreal-engine>.
- Says: input replays are compact and valid only for the exact build; Factorio refuses replays from another version. State recording with tolerant, versioned fields is what survives patches.
- Transfers: storing DTRK tracks is the right model and is what lets S3.18 change the engine freely. Any FX that must look the same in a replay has to be a pure function of the track and events.

### H5. Commitments and public randomness
Sources: provably-fair overview, 2026-02-05 (vendor) [F] <https://chain.link/article/provably-fair-randomness>; drand security model [F] <https://docs.drand.love/docs/security-model/>; NIST randomness beacons, 2026-11-05 [F] <https://csrc.nist.gov/projects/interoperable-randomness-beacons>.
- Says: a hash commitment proves the seed was not changed after it was published; it does not prove the operator did not pick among many seeds. drand publishes verifiable randomness every 3 seconds that nobody can predict.
- Transfers: our commitment is stored but never shown to the audience (audit section 4), and the server picks the seed at lock. Mixing a future beacon round into the seed and committing the config digest closes the gap; our estimate is 1–2 person-weeks. The "seed grinding" critique itself is [S] only.

### H6. Outcome architectures in other products
Sources: UK Gambling Commission RTS 7, updated 2024-05-07 [F] <https://www.gamblingcommission.gov.uk/manual/remote-gambling-and-software-technical-standards/rts-7-generation-of-random-outcomes>; US patent 6,921,331 (virtual races), 2005 [F] <https://patents.google.com/patent/US6921331>; US patent 8,360,835, 2013 [F] <https://patents.google.com/patent/US8360835>.
- Says: virtual racing traditionally draws one random number and plays a matching pre-recorded race; a 2008 patent markets an outcome determined as the event unfolds as an advance over that. Regulation requires acceptably random results and forbids falsely displayed near-misses.
- Transfers: see `03-concept-exploration.md` section 4. Whether Marbles on Stream is deterministic was not found.

### H7. Watching through a shared screen
Sources: Microsoft Teams network guidance, 2026-12-09 [F] <https://learn.microsoft.com/en-us/microsoftteams/prepare-network>; Teams choppy-video guidance, 2026-11-09 [F] <https://learn.microsoft.com/en-us/troubleshoot/microsoftteams/meetings/fix-choppy-video>; Chrome background tabs [F] <https://developer.chrome.com/blog/background_tabs>; W3C content hints, 2025-09-19 [F] <https://www.w3.org/TR/mst-content-hint/>.
- Says: Teams screen sharing adapts between 1.875 and 30 fps with bandwidth and defaults to a low frame rate that favours resolution; the presenter can optimise for motion at the cost of resolution. Chrome does not run `requestAnimationFrame` in background pages.
- Transfers: design beats to last at least 300–500 ms and to read as large shapes; carry key moments with sound and a result panel as well; ask the host to share with motion optimisation, and invite viewers to open the link themselves (each browser renders locally).

## I. What we could not find or verify

- No audience data for any "who is in danger" graphic, for a race against a wheel as a loser picker, or for chat-entered auto-racers.
- No precedent for a whole-field rewind or a gap-freezing formation phase in anything watched; no racing game with a rank-swap item.
- No developer source for Marbles on Stream, Wreckfest, Duck Game or Camel Up; no Mediatonic GDC talk.
- Unverified or snippet-only: Konno's 2011 Blue Shell rationale (Kotaku), Sid Meier's odds anecdotes, Gerling et al. 2014 and Hicks et al. 2019 results, effect sizes for the Wimbledon and Premier League studies, Eiserloh's camera-shake slides, the seed-grinding critique, Rottenberg 1956 and Szymanski 2003, Hades content volumes, "last-place aversion" (Kuziemko et al. 2014).
- No hard minimum size for text or sprites on a video-call tile.

## J. Counts

More than 50 games, shows, sports and products appear above, in 49 entries. 175 distinct URLs are cited; every one was opened by a researcher, and each was checked against the researchers' notes after this file was written. Each pass's full notes (about 260 opened pages, with every failed fetch listed) were working files and are not in the repository.
