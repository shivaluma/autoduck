//! River events (`sim::river`; S3.17, ten kinds since S3.18): the schedule,
//! the order of the event stream and the rule of every kind. `ts-compat`
//! builds have none.

#![allow(clippy::float_cmp)]

use race_core::sim::river::create_river_state;

fn seed(index: u32) -> String {
    format!("{:064x}", u64::from(index) * 0x9E37_79B9 + 17)
}

#[test]
fn ts_compat_has_no_river_events() {
    let state = create_river_state(&seed(1), 8);
    assert_eq!(state.events.is_empty(), race_core::TS_COMPAT);
}

#[cfg(not(feature = "ts-compat"))]
mod s3_18 {
    use std::collections::{BTreeMap, BTreeSet};

    use race_core::items::RocketRuntime;
    use race_core::math::{js_max, js_min};
    use race_core::sim::river::{RiverPhase, river_balance};
    use race_core::sim::{SimOptions, Simulation, create_simulation, step_simulation};
    use race_protocol::events::{EventKind, RiverBeat, RiverEventKind};

    use super::*;

    const TICK_RATE: u32 = 60;

    fn config(seed: &str, players: u32, extra: &str) -> race_protocol::config::ResolvedRaceConfig {
        let list: Vec<String> = (1..=players)
            .map(|index| format!(r#"{{"playerId":"{index}","name":"Duck {index}"}}"#))
            .collect();
        let json = format!(
            r#"{{"raceId":"river-test","seed":"{seed}","players":[{}]{extra}}}"#,
            list.join(",")
        );
        let input: race_protocol::config::RaceConfigInput =
            serde_json::from_str(&json).expect("config parses");
        input.resolve().expect("config resolves")
    }

    fn simulation(seed: &str, players: u32, extra: &str) -> Simulation {
        create_simulation(
            config(seed, players, extra),
            SimOptions {
                record_events: true,
                ..SimOptions::default()
            },
            None,
        )
    }

    /// The first seed whose mid-race event is `kind`.
    fn seed_with_mid(kind: RiverEventKind, players: usize) -> String {
        (0..5000)
            .map(seed)
            .find(|seed| create_river_state(seed, players).events[0].kind == kind)
            .unwrap_or_else(|| panic!("no seed rolls {kind:?} mid-race"))
    }

    /// The first seed whose final-stretch event is `kind`.
    fn seed_with_late(kind: RiverEventKind, players: usize) -> String {
        (0..5000)
            .map(seed)
            .find(|seed| create_river_state(seed, players).events[1].kind == kind)
            .unwrap_or_else(|| panic!("no seed rolls {kind:?} in the final stretch"))
    }

    /// One river event of the stream.
    #[derive(Clone, Debug, PartialEq)]
    struct Logged {
        tick: u32,
        kind: EventKind,
        source: Option<String>,
        target: Option<String>,
    }

    /// A finished race: its river events and where every duck was after each tick.
    struct Race {
        sim: Simulation,
        river: Vec<Logged>,
        /// `progress[tick][duck]`; index 0 is the start line.
        progress: Vec<Vec<f64>>,
        /// `lateral[tick][duck]`.
        lateral: Vec<Vec<f64>>,
        /// `rank[tick][duck]`.
        rank: Vec<Vec<u32>>,
    }

    impl Race {
        fn duck(&self, player_id: &str) -> usize {
            self.sim.duck_index(player_id).expect("known duck")
        }

        fn beats(&self, beat: RiverBeat) -> Vec<&Logged> {
            self.river
                .iter()
                .filter(|event| matches!(&event.kind, EventKind::RiverEventBeat(meta) if meta.beat == beat))
                .collect()
        }

        /// `(start tick, end tick)` of the event in `slot`, from the stream.
        fn window(&self, slot: u32) -> (u32, u32) {
            self.river
                .iter()
                .find_map(|event| match &event.kind {
                    EventKind::RiverEventStarted(meta) if meta.slot == slot => {
                        Some((event.tick, meta.end_tick))
                    }
                    _ => None,
                })
                .expect("the event started")
        }
    }

    fn is_river(kind: &EventKind) -> bool {
        matches!(
            kind,
            EventKind::RiverEventWarning(_)
                | EventKind::RiverEventStarted(_)
                | EventKind::RiverEventEnded(_)
                | EventKind::RiverEventBeat(_)
        )
    }

    fn run_sim(mut sim: Simulation) -> Race {
        let mut progress = vec![
            sim.ducks
                .iter()
                .map(|duck| duck.progress)
                .collect::<Vec<_>>(),
        ];
        let mut lateral = vec![
            sim.ducks
                .iter()
                .map(|duck| duck.lateral_offset)
                .collect::<Vec<_>>(),
        ];
        let mut rank = vec![
            sim.ducks
                .iter()
                .map(|duck| duck.current_rank)
                .collect::<Vec<_>>(),
        ];
        while !sim.finished && sim.tick < 90 * TICK_RATE {
            step_simulation(&mut sim, None);
            progress.push(sim.ducks.iter().map(|duck| duck.progress).collect());
            lateral.push(sim.ducks.iter().map(|duck| duck.lateral_offset).collect());
            rank.push(sim.ducks.iter().map(|duck| duck.current_rank).collect());
        }
        assert!(sim.finished, "the race finishes");
        let river = sim
            .events()
            .iter()
            .filter(|event| is_river(&event.kind))
            .map(|event| Logged {
                tick: event.tick,
                kind: event.kind.clone(),
                source: event.source_player_id.as_ref().map(ToString::to_string),
                target: event.target_player_id.as_ref().map(ToString::to_string),
            })
            .collect();
        Race {
            sim,
            river,
            progress,
            lateral,
            rank,
        }
    }

    fn run(seed: &str, players: u32) -> Race {
        run_sim(simulation(seed, players, ""))
    }

    const MID_ONLY: [RiverEventKind; 4] = [
        RiverEventKind::TicketP0,
        RiverEventKind::Quacken,
        RiverEventKind::Ufo,
        RiverEventKind::Rollback,
    ];

    #[test]
    fn every_race_rolls_two_different_events_inside_their_windows() {
        let mut mid_count: BTreeMap<&str, u32> = BTreeMap::new();
        let mut late_seen = BTreeSet::new();
        let races = 6000;
        for index in 0..races {
            let state = create_river_state(&seed(index), 8);
            assert_eq!(state.events.len(), 2);
            let (mid, late) = (&state.events[0], &state.events[1]);
            assert_ne!(mid.kind, late.kind);
            assert!(
                (river_balance::MID_TRIGGER.0..river_balance::MID_TRIGGER.1)
                    .contains(&mid.trigger_progress)
            );
            assert!(
                (river_balance::LATE_TRIGGER.0..river_balance::LATE_TRIGGER.1)
                    .contains(&late.trigger_progress)
            );
            assert_eq!(mid.phase, RiverPhase::Pending);
            assert!(
                !MID_ONLY.contains(&late.kind),
                "{:?} never runs in the final stretch",
                late.kind
            );
            *mid_count.entry(mid.kind.as_str()).or_default() += 1;
            late_seen.insert(late.kind.as_str());
        }
        assert_eq!(mid_count.len(), 10, "every kind shows up: {mid_count:?}");
        assert_eq!(late_seen.len(), 6, "{late_seen:?}");
        // The mid-race shares follow the weight table (out of 100), within 2 points.
        for (kind, weight) in river_balance::MID_WEIGHTS {
            let share = f64::from(mid_count[kind.as_str()]) * 100.0 / f64::from(races);
            assert!(
                (share - f64::from(weight)).abs() < 2.0,
                "{kind:?}: {share:.1} % against a weight of {weight}"
            );
        }
    }

    #[test]
    fn the_schedule_depends_on_the_seed_only() {
        assert_eq!(
            create_river_state(&seed(3), 8).events,
            create_river_state(&seed(3), 8).events
        );
        // The lobby size only changes the per-duck draws.
        for index in 0..50 {
            let (small, large) = (
                create_river_state(&seed(index), 8),
                create_river_state(&seed(index), 14),
            );
            assert_eq!(small.events[0].kind, large.events[0].kind);
            assert_eq!(small.events[1].kind, large.events[1].kind);
            assert_eq!(
                small.events[0].trigger_progress,
                large.events[0].trigger_progress
            );
        }
    }

    #[test]
    fn a_solo_duck_gets_no_events() {
        assert!(create_river_state(&seed(1), 1).events.is_empty());
    }

    /// The ticks on which the river itself may move a duck backwards or far:
    /// the UFO's swap tick and every tick of a rollback.
    fn relocation_ticks(race: &Race) -> BTreeSet<u32> {
        let mut ticks = BTreeSet::new();
        for event in &race.river {
            match &event.kind {
                EventKind::RiverEventBeat(meta) if meta.beat == RiverBeat::Swap => {
                    ticks.insert(event.tick);
                }
                EventKind::RiverEventStarted(meta) if meta.kind == RiverEventKind::Rollback => {
                    ticks.extend(event.tick..meta.end_tick);
                }
                _ => {}
            }
        }
        ticks
    }

    #[test]
    fn events_are_announced_then_run_one_at_a_time() {
        let base = race_core::config::base_speed() / f64::from(TICK_RATE);
        let mut started_kinds = BTreeSet::new();
        for index in 0..60 {
            let race = run(&seed(index), 8);
            let relocations = relocation_ticks(&race);
            for tick in 1..race.progress.len() {
                for duck in 0..race.sim.ducks.len() {
                    let moved = race.progress[tick][duck] - race.progress[tick - 1][duck];
                    if relocations.contains(&u32::try_from(tick).unwrap()) {
                        continue;
                    }
                    assert!(
                        moved >= 0.0,
                        "race {index}: a duck only goes back in a swap or a rollback"
                    );
                    // Closing on Mother Duck's line (x 1.7 of the pace) on top of a boost
                    // is the fastest a duck moves.
                    assert!(
                        moved < base * 4.5,
                        "race {index}: no teleport: {moved} per tick"
                    );
                }
            }

            // Warning, start, beats, end for the mid event, then for the late
            // one (the late event can be cut short by the finish, never
            // skipped entirely: its window opens at 84 % at the latest).
            let lifecycle: Vec<&Logged> = race
                .river
                .iter()
                .filter(|event| !matches!(event.kind, EventKind::RiverEventBeat(_)))
                .collect();
            assert!(lifecycle.len() >= 4, "race {index}: {lifecycle:?}");
            let mut previous_end = 0;
            for chunk in lifecycle.chunks(3) {
                let EventKind::RiverEventWarning(warning) = &chunk[0].kind else {
                    panic!("race {index}: expected a warning, got {:?}", chunk[0]);
                };
                assert!(chunk[0].tick >= previous_end, "events never overlap");
                assert_eq!(warning.start_tick - chunk[0].tick, 150, "2.5 s of warning");
                let Some(start) = chunk.get(1) else {
                    continue; // The race ended during the warning.
                };
                let EventKind::RiverEventStarted(started) = &start.kind else {
                    panic!("race {index}: expected a start, got {start:?}");
                };
                assert_eq!(start.tick, warning.start_tick);
                assert_eq!(started.kind, warning.kind);
                started_kinds.insert(started.kind.as_str());
                // A balance check on these sampled seeds, not a rule of the
                // scheduler: the late event is announced by 84 % and starts
                // 2.5 s later whatever the leader has covered by then.
                let leader = race.progress[start.tick as usize - 1]
                    .iter()
                    .copied()
                    .fold(0.0, js_max);
                assert!(
                    leader < 0.90,
                    "race {index}: {:?} started at {leader}",
                    started.kind
                );
                for effect in &started.effects {
                    match started.kind {
                        RiverEventKind::Whirlpool => {
                            assert!((0.7..1.0).contains(&effect.multiplier));
                        }
                        RiverEventKind::FlashFlood | RiverEventKind::BreadRain => {
                            assert!(effect.multiplier > 1.0 && effect.multiplier <= 1.2);
                        }
                        RiverEventKind::Gust => assert!((0.86..=1.13).contains(&effect.multiplier)),
                        RiverEventKind::Crocodile => {
                            assert!([1.14, 1.07].contains(&effect.multiplier));
                        }
                        RiverEventKind::TicketP0 => assert_eq!(effect.multiplier, 1.10),
                        RiverEventKind::Quacken => {
                            assert!([1.5, 0.55].contains(&effect.multiplier));
                        }
                        RiverEventKind::MotherDuck
                        | RiverEventKind::Ufo
                        | RiverEventKind::Rollback => {
                            panic!("{:?} lists no effects", started.kind);
                        }
                    }
                }
                match started.kind {
                    RiverEventKind::Whirlpool | RiverEventKind::Quacken => {
                        assert!(started.effects.len() <= 3);
                    }
                    RiverEventKind::BreadRain => assert!(started.effects.len() <= 4),
                    RiverEventKind::FlashFlood => assert!(started.effects.len() <= 7),
                    RiverEventKind::Crocodile => assert!(started.effects.len() <= 2),
                    RiverEventKind::TicketP0 => assert_eq!(started.effects.len(), 1),
                    _ => {}
                }
                if let Some(end) = chunk.get(2) {
                    let EventKind::RiverEventEnded(ended) = &end.kind else {
                        panic!("race {index}: expected an end, got {end:?}");
                    };
                    assert_eq!(end.tick, started.end_tick);
                    assert_eq!(ended.kind, started.kind);
                    previous_end = end.tick;
                }
            }
            // A beat belongs to the running event; a mark comes with its warning.
            for event in &race.river {
                let EventKind::RiverEventBeat(beat) = &event.kind else {
                    continue;
                };
                let (start, end) = race.window(beat.slot);
                if beat.beat == RiverBeat::Mark {
                    assert_eq!(event.tick + 150, start, "race {index}: {event:?}");
                    assert_eq!(beat.value, 2.5);
                } else {
                    assert!(
                        (start..end).contains(&event.tick),
                        "race {index}: {event:?}"
                    );
                }
            }
        }
        assert!(started_kinds.len() >= 8, "{started_kinds:?}");
    }

    #[test]
    fn the_same_seed_replays_the_same_events() {
        for kind in RiverEventKind::ALL {
            let seed = seed_with_mid(*kind, 8);
            assert_eq!(run(&seed, 8).river, run(&seed, 8).river, "{kind:?}");
        }
    }

    #[test]
    fn every_lobby_size_finishes() {
        for players in 2..=16 {
            for index in 0..6 {
                let race = run(&seed(1000 + players * 31 + index), players);
                assert!(race.sim.ducks.iter().all(|duck| duck.finished));
                assert!(
                    race.progress
                        .iter()
                        .flatten()
                        .all(|value| value.is_finite())
                );
            }
            // The kinds that pick ducks, on every lobby size.
            for kind in MID_ONLY {
                let race = run(&seed_with_mid(kind, players as usize), players);
                assert!(race.sim.finished, "{kind:?} with {players} ducks");
            }
        }
    }

    #[test]
    fn crocodile_chases_whoever_is_last() {
        for (seed, slot) in [
            (seed_with_mid(RiverEventKind::Crocodile, 8), 0),
            (seed_with_late(RiverEventKind::Crocodile, 8), 1),
        ] {
            let race = run(&seed, 8);
            let (start, end) = race.window(slot);
            let chases: Vec<&Logged> = race
                .beats(RiverBeat::Chase)
                .into_iter()
                .filter(|event| (start..end).contains(&event.tick))
                .collect();
            assert_eq!(
                chases[0].tick, start,
                "the first chase comes with the start"
            );
            for pair in chases.windows(2) {
                assert!(
                    pair[1].tick - pair[0].tick >= 21,
                    "at most one chase beat per 0.35 s"
                );
                assert_ne!(pair[0].source, pair[1].source);
            }
            for chase in &chases {
                // The chased duck was last when the tick began.
                let duck = race.duck(chase.source.as_deref().expect("a chased duck"));
                assert_eq!(race.rank[chase.tick as usize - 1][duck], 8);
            }
        }
    }

    #[test]
    fn mother_duck_closes_the_pack_and_keeps_the_order() {
        fn spread(sim: &Simulation) -> f64 {
            let progress = sim.ducks.iter().map(|duck| duck.progress);
            progress.clone().fold(f64::MIN, js_max) - progress.fold(f64::MAX, js_min)
        }
        let extra = r#","pickupConfig":{"enabled":false}"#;
        let mut shrunk = 0;
        for (seed, slot, players) in [
            (seed_with_mid(RiverEventKind::MotherDuck, 8), 0, 8),
            (seed_with_late(RiverEventKind::MotherDuck, 8), 1, 8),
            (seed_with_mid(RiverEventKind::MotherDuck, 16), 0, 16),
        ] {
            let mut sim = simulation(&seed, players, extra);
            while sim.river.events[slot].phase != RiverPhase::Active && !sim.finished {
                step_simulation(&mut sim, None);
            }
            assert!(!sim.finished, "the event starts");
            // The step that started the event already moved the ducks once.
            let event = sim.river.events[slot].clone();
            assert_eq!(event.end_tick - event.start_tick, 180, "3 s of procession");
            let before = spread(&sim);
            let order_before: Vec<u32> = sim.ducks.iter().map(|duck| duck.current_rank).collect();
            for (duck, column) in sim.ducks.iter().zip(&event.columns) {
                // Two abreast: odd ranks left, even ranks right. The ranks
                // are the ones before the step that started the event.
                assert_eq!(column.abs(), 0.16);
                assert_eq!(duck.desired_lateral_offset, *column);
            }
            let (left, right): (Vec<f64>, Vec<f64>) =
                event.columns.iter().partition(|column| **column < 0.0);
            assert_eq!(left.len(), right.len(), "two columns of the same length");
            let mut finished_inside = false;
            while sim.tick + 1 < event.end_tick && !sim.finished {
                let last: Vec<f64> = sim.ducks.iter().map(|duck| duck.progress).collect();
                step_simulation(&mut sim, None);
                finished_inside |= sim.ducks.iter().any(|duck| duck.finished);
                for (duck, last) in sim.ducks.iter().zip(&last) {
                    assert!(duck.progress > *last || duck.finished, "nobody stops");
                }
            }
            if finished_inside {
                continue;
            }
            let after = spread(&sim);
            assert!(
                after < before * 0.75,
                "the pack closes up: {before} to {after}"
            );
            assert!(
                after > before * 0.3,
                "but nobody is brought level: {before} to {after}"
            );
            // The order is kept, up to neighbours that were level.
            let moved: u32 = sim
                .ducks
                .iter()
                .zip(&order_before)
                .map(|(duck, before)| duck.current_rank.abs_diff(*before))
                .sum();
            assert!(moved <= 4, "the order is kept: {moved} places moved");
            shrunk += 1;
        }
        assert!(shrunk >= 2);

        let race = run(&seed_with_mid(RiverEventKind::MotherDuck, 8), 8);
        let started = race
            .river
            .iter()
            .find_map(|event| match &event.kind {
                EventKind::RiverEventStarted(meta) if meta.kind == RiverEventKind::MotherDuck => {
                    Some(meta)
                }
                _ => None,
            })
            .expect("Mother Duck started");
        assert!(started.effects.is_empty());
    }

    #[test]
    fn ticket_p0_passes_on_contact_and_blows_on_its_last_holder() {
        let mut passes = 0;
        for players in [3_u32, 8, 12] {
            let seed = seed_with_mid(RiverEventKind::TicketP0, players as usize);
            let race = run(&seed, players);
            let (start, end) = race.window(0);
            assert_eq!(end - start, 450, "a 6 s fuse and a 1.5 s penalty");

            let assigns = race.beats(RiverBeat::Assign);
            assert_eq!(assigns.len(), if players >= 10 { 2 } else { 1 });
            assert!(assigns.iter().all(|event| event.tick == start));
            // The first holders were named with the warning.
            let marks = race.beats(RiverBeat::Mark);
            assert_eq!(
                marks.iter().map(|event| &event.source).collect::<Vec<_>>(),
                assigns
                    .iter()
                    .map(|event| &event.source)
                    .collect::<Vec<_>>()
            );

            // Follow each ticket through its passes.
            let mut holders: Vec<(String, Option<String>, u32)> = assigns
                .iter()
                .map(|event| (event.source.clone().unwrap(), None, start))
                .collect();
            for pass in race.beats(RiverBeat::Pass) {
                passes += 1;
                let (from, to) = (pass.source.clone().unwrap(), pass.target.clone().unwrap());
                assert!(pass.tick < start + 360, "no pass after the blow");
                assert!(
                    holders.iter().all(|(holder, _, _)| *holder != to),
                    "one ticket per duck"
                );
                let ticket = holders
                    .iter_mut()
                    .find(|(holder, _, _)| *holder == from)
                    .expect("the giver holds a ticket");
                assert_ne!(
                    ticket.1.as_ref(),
                    Some(&to),
                    "a ticket is never handed straight back"
                );
                assert!(
                    pass.tick - ticket.2 >= 36,
                    "0.6 s before a new holder can pass it on"
                );
                // The two ducks touch.
                let (giver, receiver) = (race.duck(&from), race.duck(&to));
                let gap = (race.progress[pass.tick as usize - 1][giver]
                    - race.progress[pass.tick as usize - 1][receiver])
                    .abs();
                assert!(gap < 0.009, "passed across {gap}");
                *ticket = (to, Some(from), pass.tick);
            }

            let blows = race.beats(RiverBeat::Blow);
            assert_eq!(blows.len(), holders.len());
            let base = race_core::config::base_speed() / f64::from(TICK_RATE);
            for blow in blows {
                assert_eq!(blow.tick, start + 360);
                let holder = blow.source.clone().unwrap();
                assert!(holders.iter().any(|(last, _, _)| *last == holder));
                // The last holder crawls for the 1.5 s of the penalty.
                let duck = race.duck(&holder);
                let crawled = race.progress[end as usize - 1][duck]
                    - race.progress[blow.tick as usize - 1][duck];
                assert!(crawled < base * 90.0 * 0.7, "the holder crawled {crawled}");
            }
        }
        assert!(passes > 0, "tickets do get passed");
    }

    #[test]
    fn quacken_flings_or_slams_a_third_of_the_field() {
        for (players, grabbed) in [(2_u32, 2_usize), (5, 2), (8, 3), (16, 5)] {
            let seed = seed_with_mid(RiverEventKind::Quacken, players as usize);
            let race = run(&seed, players);
            let (start, end) = race.window(0);
            assert_eq!(end - start, 90);
            let beats: Vec<&Logged> = race
                .river
                .iter()
                .filter(|event| {
                    matches!(&event.kind, EventKind::RiverEventBeat(meta)
                        if matches!(meta.beat, RiverBeat::Fling | RiverBeat::Slam))
                })
                .collect();
            assert_eq!(beats.len(), grabbed, "{players} ducks");
            // The catch was named with the warning.
            let marks = race.beats(RiverBeat::Mark);
            assert_eq!(
                marks.iter().map(|event| &event.source).collect::<Vec<_>>(),
                beats.iter().map(|event| &event.source).collect::<Vec<_>>()
            );
            let ducks: BTreeSet<&str> = beats
                .iter()
                .map(|event| event.source.as_deref().unwrap())
                .collect();
            assert_eq!(ducks.len(), grabbed, "a duck is grabbed once");
            for beat in beats {
                assert_eq!(beat.tick, start);
                let EventKind::RiverEventBeat(meta) = &beat.kind else {
                    unreachable!()
                };
                assert_eq!(
                    meta.value,
                    if meta.beat == RiverBeat::Fling {
                        1.5
                    } else {
                        0.55
                    }
                );
            }
        }
        // Fling and slam are a coin flip per grabbed duck.
        let (mut flings, mut slams) = (0_u32, 0_u32);
        for index in 0..400 {
            let state = create_river_state(&seed(index), 8);
            if state.events[0].kind != RiverEventKind::Quacken {
                continue;
            }
            let race = run(&seed(index), 8);
            flings += u32::try_from(race.beats(RiverBeat::Fling).len()).unwrap();
            slams += u32::try_from(race.beats(RiverBeat::Slam).len()).unwrap();
        }
        assert!(flings + slams >= 60, "{flings} + {slams}");
        let share = f64::from(flings) / f64::from(flings + slams);
        assert!((0.3..0.7).contains(&share), "flung {share}");
    }

    #[test]
    fn ufo_swaps_its_pairs() {
        let base = race_core::config::base_speed() / f64::from(TICK_RATE);
        for (players, pairs, apart) in [
            (2_u32, 1_usize, 1_u32),
            (3, 1, 1),
            (7, 1, 2),
            (8, 1, 2),
            (10, 2, 3),
            (16, 2, 4),
        ] {
            let seed = seed_with_mid(RiverEventKind::Ufo, players as usize);
            let race = run(&seed, players);
            let (start, end) = race.window(0);
            assert_eq!(end - start, 108);
            let abducts = race.beats(RiverBeat::Abduct);
            assert_eq!(abducts.len(), pairs, "{players} ducks");
            assert!(abducts.iter().all(|event| event.tick == start));
            let swaps = race.beats(RiverBeat::Swap);
            assert_eq!(swaps.len(), pairs);
            // The pairs were named with the warning.
            let marks = race.beats(RiverBeat::Mark);
            assert_eq!(marks.len(), pairs);
            for (mark, abduct) in marks.iter().zip(&abducts) {
                assert_eq!(
                    (&mark.source, &mark.target),
                    (&abduct.source, &abduct.target)
                );
            }
            let mut taken = BTreeSet::new();
            for (abduct, swap) in abducts.iter().zip(&swaps) {
                assert_eq!(
                    (&abduct.source, &abduct.target),
                    (&swap.source, &swap.target)
                );
                assert_eq!(swap.tick, end - 24, "the swap leaves 0.4 s for the drop");
                let first = race.duck(swap.source.as_deref().unwrap());
                let second = race.duck(swap.target.as_deref().unwrap());
                assert!(
                    taken.insert(first) && taken.insert(second),
                    "a duck is in one pair"
                );
                // A quarter of the field apart in the running order when they are named.
                let ranks = &race.rank[start as usize - 151];
                assert_eq!(
                    ranks[first].abs_diff(ranks[second]),
                    apart,
                    "{players} ducks"
                );
                let before = &race.progress[swap.tick as usize - 1];
                let after = &race.progress[swap.tick as usize];
                let EventKind::RiverEventBeat(meta) = &swap.kind else {
                    unreachable!()
                };
                assert_eq!(meta.value, before[second] - before[first]);
                // Each duck is where the other was, plus its own move this tick.
                for (duck, other) in [(first, second), (second, first)] {
                    let moved = after[duck] - before[other];
                    assert!((0.0..base * 3.0).contains(&moved), "{moved}");
                }
            }
        }
    }

    #[test]
    fn a_rocket_loses_a_target_the_ufo_carried_behind_it() {
        let seed = seed_with_mid(RiverEventKind::Ufo, 8);
        let mut sim = simulation(&seed, 8, r#","pickupConfig":{"enabled":false}"#);
        while sim.river.events[0].phase != RiverPhase::Active {
            step_simulation(&mut sim, None);
        }
        let swap_tick = sim.river.events[0].swap_tick;
        while sim.tick + 1 < swap_tick {
            step_simulation(&mut sim, None);
        }
        // A rocket in flight between the two ducks, locked on the one ahead.
        let (first, second) = sim.river.events[0].pairs[0];
        let (ahead, behind) = if sim.ducks[first].progress > sim.ducks[second].progress {
            (first, second)
        } else {
            (second, first)
        };
        let middle = f64::midpoint(sim.ducks[ahead].progress, sim.ducks[behind].progress);
        let tick = i64::from(sim.tick);
        let shooter = (0..sim.ducks.len())
            .find(|duck| *duck != ahead && *duck != behind)
            .unwrap();
        sim.item_state.rockets.push(RocketRuntime {
            id: 9_999,
            source_player_id: sim.ducks[shooter].player_id.clone(),
            target_player_id: sim.ducks[ahead].player_id.clone(),
            progress: middle,
            spawned_at_tick: tick - 30,
            expires_at_tick: tick + 600,
            kind: race_core::items::ProjectileSource::Prep,
            speed_per_second: 0.0,
            hit_radius: 0.0,
            retargeted: false,
            launch_at_tick: tick - 30,
        });
        let gap = sim.ducks[ahead].progress - sim.ducks[behind].progress;
        assert!(gap > 0.0, "the pair is apart");
        let events_before = sim.events().len();
        step_simulation(&mut sim, None); // the swap
        step_simulation(&mut sim, None); // the rocket's next update
        let after: Vec<&str> = sim.events()[events_before..]
            .iter()
            .map(race_protocol::events::RaceEvent::type_name)
            .collect();
        assert!(after.contains(&"ROCKET_EXPIRED"), "{after:?}");
        assert!(!after.contains(&"ROCKET_HIT"), "{after:?}");
        assert!(
            sim.item_state
                .rockets
                .iter()
                .all(|rocket| rocket.id != 9_999)
        );
    }

    #[test]
    fn rollback_takes_every_duck_back_three_seconds() {
        for players in [2_u32, 8, 16] {
            let seed = seed_with_mid(RiverEventKind::Rollback, players as usize);
            let race = run(&seed, players);
            let (start, end) = race.window(0);
            assert_eq!(end - start, 60, "1 s of rewind");
            let rewinds = race.beats(RiverBeat::Rewind);
            assert_eq!(rewinds.len(), 1);
            assert_eq!(rewinds[0].tick, start);
            let (start, end) = (start as usize, end as usize);
            for duck in 0..players as usize {
                for tick in start..end {
                    assert!(
                        race.progress[tick][duck] <= race.progress[tick - 1][duck],
                        "tick {tick}: a duck only goes back during the rewind"
                    );
                }
                // History entry `t` is where the duck was when tick `t` began.
                assert_eq!(
                    race.progress[end - 1][duck],
                    race.progress[start - 181][duck],
                    "back where it was 3 s before the start"
                );
                assert_eq!(
                    race.lateral[end - 1][duck],
                    race.lateral[start - 181][duck],
                    "in the lane it was in then"
                );
                assert!(
                    race.progress[end][duck] > race.progress[end - 1][duck],
                    "then on again"
                );
            }
        }
    }

    #[test]
    fn late_kinds_never_move_a_duck_backwards() {
        for index in 0..40 {
            let race = run(&seed(index), 8);
            let Some((start, _)) = race.river.iter().find_map(|event| match &event.kind {
                EventKind::RiverEventStarted(meta) if meta.slot == 1 => {
                    Some((event.tick, meta.end_tick))
                }
                _ => None,
            }) else {
                continue;
            };
            for tick in start as usize..race.progress.len() {
                for duck in 0..8 {
                    assert!(race.progress[tick][duck] >= race.progress[tick - 1][duck]);
                }
            }
        }
    }
}
