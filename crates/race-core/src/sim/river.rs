//! River events: two race-wide, telegraphed events per race (S3.17), ten
//! kinds since S3.18.
//!
//! Every race rolls one event for the middle of the race and a different one
//! for the final stretch, from the seed alone (stream `river-events`). An
//! event is announced when the leader reaches its trigger progress
//! ([`RiverPhase::Warning`], `WARNING_SECONDS` long) and then runs for a
//! fixed time. Events never overlap.
//!
//! | Event | Effect |
//! |---|---|
//! | Flash flood | every duck gains speed in proportion to its gap to the leader, so the field closes up |
//! | Whirlpool | the three ducks in front when it opens are dragged back |
//! | Gust | every duck gets its own random push or headwind |
//! | Bread rain | the back half of the field (when it starts) sprints |
//! | Crocodile | whoever is last right now sprints, and the duck in front of it a little |
//! | Mother Duck | the pack falls in line behind her, two abreast: the order is kept, the gaps shrink |
//! | Ticket P0 | a hot potato: it passes on contact, and its holder is slowed when the fuse runs out |
//! | Quacken | a third of the field is grabbed: each grabbed duck is flung forward or slammed down |
//! | UFO | random pairs of ducks swap places |
//! | Rollback | every duck travels back along its own path to where it was 3 s earlier |
//!
//! The first four only scale how far a duck moves per tick. The S3.18 kinds
//! add three things an event can do: steer a duck ([`river_lateral_target`]),
//! move ducks ([`tick_river`] swaps and rewinds positions before the ducks
//! move) and report what happens inside it (`RIVER_EVENT_BEAT`).
//!
//! The rules are public and identical for every duck: nothing here reads a
//! player's identity, loadout or history. Random picks are draws from the
//! seed over duck slots. `ts-compat` builds (S3.15) have no river events.

use alloc::vec::Vec;

use race_protocol::events::{
    EventKind, RiverBeat, RiverEventBeatMeta, RiverEventEffect, RiverEventEndedMeta,
    RiverEventKind, RiverEventStartedMeta, RiverEventWarningMeta,
};

use super::events::Emitter;
use super::state::DuckPhysicsState;
use crate::math::{abs, js_clamp, js_max, js_min, js_round};
use crate::rng::create_race_rng;

/// Tuning of the river events.
pub mod river_balance {
    use race_protocol::events::RiverEventKind;

    /// Seconds between the announcement and the start.
    pub const WARNING_SECONDS: f64 = 2.5;
    /// The middle event is announced when the leader's progress reaches a point in this range.
    pub const MID_TRIGGER: (f64, f64) = (0.36, 0.54);
    /// The final-stretch event is announced in this range.
    pub const LATE_TRIGGER: (f64, f64) = (0.74, 0.84);

    /// How likely each kind is in the middle of the race (weights, not percent).
    pub const MID_WEIGHTS: [(RiverEventKind, u32); 10] = [
        (RiverEventKind::FlashFlood, 12),
        (RiverEventKind::Whirlpool, 12),
        (RiverEventKind::Gust, 12),
        (RiverEventKind::BreadRain, 12),
        (RiverEventKind::Crocodile, 12),
        (RiverEventKind::MotherDuck, 8),
        (RiverEventKind::TicketP0, 12),
        (RiverEventKind::Quacken, 10),
        (RiverEventKind::Ufo, 7),
        (RiverEventKind::Rollback, 3),
    ];
    /// The kinds of the final stretch. The ones that move ducks a long way
    /// at once (Ticket P0, Quacken, UFO, Rollback) only happen mid-race.
    pub const LATE_WEIGHTS: [(RiverEventKind, u32); 6] = [
        (RiverEventKind::FlashFlood, 20),
        (RiverEventKind::Whirlpool, 20),
        (RiverEventKind::Gust, 15),
        (RiverEventKind::BreadRain, 13),
        (RiverEventKind::Crocodile, 17),
        (RiverEventKind::MotherDuck, 15),
    ];

    pub mod flash_flood {
        pub const DURATION_SECONDS: f64 = 4.0;
        /// Extra speed per unit of progress behind the leader.
        pub const GAIN_PER_PROGRESS: f64 = 4.0;
        pub const MAXIMUM_BONUS: f64 = 0.18;
    }

    pub mod whirlpool {
        pub const DURATION_SECONDS: f64 = 2.2;
        /// Speed multiplier of the ducks ranked 1, 2 and 3 when it opens.
        pub const DRAG: [f64; 3] = [0.78, 0.84, 0.90];
    }

    pub mod gust {
        pub const DURATION_SECONDS: f64 = 3.0;
        pub const MINIMUM_MULTIPLIER: f64 = 0.86;
        pub const MAXIMUM_MULTIPLIER: f64 = 1.13;
    }

    pub mod bread_rain {
        pub const DURATION_SECONDS: f64 = 3.0;
        /// Speed multiplier of the last duck; it fades linearly to 1 at the middle of the field.
        pub const MAXIMUM_MULTIPLIER: f64 = 1.13;
    }

    pub mod crocodile {
        pub const DURATION_SECONDS: f64 = 3.5;
        /// Speed multiplier of whoever is last on this tick.
        pub const LAST_MULTIPLIER: f64 = 1.14;
        /// Speed multiplier of the duck just ahead of the last one.
        pub const SECOND_LAST_MULTIPLIER: f64 = 1.07;
        /// The second-last duck is only chased in lobbies of at least this size.
        pub const SECOND_LAST_FROM_DUCKS: usize = 4;
        /// Shortest time between two `CHASE` beats.
        pub const CHASE_BEAT_GAP_SECONDS: f64 = 0.35;
    }

    pub mod mother_duck {
        pub const DURATION_SECONDS: f64 = 3.0;
        /// Lateral offset of the two columns (odd ranks left, even ranks right).
        pub const COLUMN_OFFSET: f64 = 0.16;
        /// The gaps of the pack shrink towards this share of what they were.
        pub const GAP_SHARE: f64 = 0.5;
        /// How hard a duck closes on its place in the line: extra speed per
        /// unit of progress it is away from it.
        pub const CLOSING_GAIN: f64 = 40.0;
        /// Bounds of a duck's speed against the pack's pace while it closes.
        pub const MINIMUM_PACE_SHARE: f64 = 0.45;
        pub const MAXIMUM_PACE_SHARE: f64 = 1.7;
        /// Bound of the correction that brings a duck's own speed to the pace.
        pub const MAXIMUM_CORRECTION: f64 = 3.0;
    }

    pub mod ticket_p0 {
        /// Seconds from the assignment to the blow.
        pub const FUSE_SECONDS: f64 = 6.0;
        /// Seconds the last holder is slowed after the blow.
        pub const PENALTY_SECONDS: f64 = 1.5;
        /// Speed multiplier of a holder while the fuse burns.
        pub const HOLDER_MULTIPLIER: f64 = 1.10;
        /// Speed multiplier of the last holder after the blow.
        pub const PENALTY_MULTIPLIER: f64 = 0.4;
        /// Seconds a new holder keeps the ticket before it can pass it on.
        pub const PASS_COOLDOWN_SECONDS: f64 = 0.6;
        /// A holder passes the ticket to a duck this close (the contact radii of a collision).
        pub const PASS_PROGRESS_RADIUS: f64 = 0.009;
        pub const PASS_LATERAL_RADIUS: f64 = 0.18;
        /// Lobbies of at least this size get two tickets.
        pub const SECOND_TICKET_FROM_DUCKS: usize = 10;
    }

    pub mod quacken {
        pub const DURATION_SECONDS: f64 = 1.5;
        pub const FLING_MULTIPLIER: f64 = 1.5;
        pub const SLAM_MULTIPLIER: f64 = 0.55;
        /// One duck in this many is grabbed (rounded), at least `MINIMUM_GRABBED`.
        pub const DUCKS_PER_GRAB: f64 = 3.0;
        pub const MINIMUM_GRABBED: usize = 2;
    }

    pub mod ufo {
        pub const DURATION_SECONDS: f64 = 1.8;
        /// Seconds between the swap and the end of the event.
        pub const DROP_SECONDS: f64 = 0.4;
        /// Lobbies of at least this size lose two pairs.
        pub const SECOND_PAIR_FROM_DUCKS: usize = 10;
        /// The two ducks of a pair are this share of the racing field apart
        /// in the running order (rounded, at least one place): 2 places with 8 ducks.
        pub const PAIR_DISTANCE_SHARE: f64 = 0.25;
    }

    pub mod rollback {
        /// Seconds the rewind takes on screen.
        pub const DURATION_SECONDS: f64 = 1.0;
        /// Seconds of the race it undoes.
        pub const REWIND_SECONDS: f64 = 3.0;
    }
}

/// Where an event is in its life.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RiverPhase {
    /// Not announced yet.
    Pending,
    /// Announced; starts at `start_tick`.
    Warning,
    Active,
    Over,
}

/// One Ticket P0.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Ticket {
    /// Index of the duck holding it.
    pub holder: usize,
    /// The duck it came from: a ticket is never handed straight back.
    pub received_from: Option<usize>,
    /// First tick the holder can pass it on.
    pub pass_from_tick: u32,
}

/// One scheduled event.
#[derive(Clone, Debug, PartialEq)]
pub struct RiverEvent {
    pub kind: RiverEventKind,
    /// The leader's progress at which the event is announced.
    pub trigger_progress: f64,
    pub phase: RiverPhase,
    /// First active tick (set at the announcement).
    pub start_tick: u32,
    /// First tick after the event.
    pub end_tick: u32,
    /// Per-duck speed multiplier fixed at the start (whirlpool, gust, bread
    /// rain, Quacken), indexed like `Simulation::ducks`. Empty until the
    /// event starts; all 1 for the other kinds.
    pub multipliers: Vec<f64>,
    /// One uniform draw in `[0, 1)` per duck slot, taken from the seed at
    /// creation (the gust's push, the Quacken's fling or slam).
    draws: Vec<f64>,
    /// A seeded shuffle of the duck slots: who is grabbed, abducted or
    /// handed a ticket is read from its front.
    order: Vec<usize>,
    /// The ducks picked at the announcement: the Quacken's catch, the first
    /// ticket holders.
    pub marked: Vec<usize>,
    /// Ticket P0: the tickets in play.
    pub tickets: Vec<Ticket>,
    /// Ticket P0: the tick the fuse runs out.
    pub blow_tick: u32,
    /// Ticket P0: the fuse has run out.
    pub blown: bool,
    /// UFO: the pairs, picked at the announcement.
    pub pairs: Vec<(usize, usize)>,
    /// UFO: the tick the pairs swap.
    pub swap_tick: u32,
    /// UFO: the pairs have swapped.
    pub swapped: bool,
    /// Crocodile: the duck last reported as chased, and when.
    pub chase_target: Option<usize>,
    chase_beat_tick: u32,
    /// Mother Duck: the pace of the procession (`DuckPhysicsState::speed` units).
    pub pace: f64,
    /// Mother Duck: where the middle of the procession is at the end of this tick.
    pub anchor: f64,
    /// Mother Duck: each duck's place in the line, as progress relative to
    /// `anchor` (its gap to the middle of the pack at the start, shrunk).
    pub line: Vec<f64>,
    /// Mother Duck: each duck's column, as a lateral offset.
    pub columns: Vec<f64>,
}

/// What happened to an event on this tick (for the event stream).
#[derive(Clone, Debug, PartialEq)]
pub enum RiverTransition {
    Warned {
        index: usize,
    },
    Started {
        index: usize,
    },
    Ended {
        index: usize,
    },
    /// Something inside a running event; `source` and `target` are duck indices.
    Beat {
        index: usize,
        beat: RiverBeat,
        source: Option<usize>,
        target: Option<usize>,
        value: f64,
    },
}

/// Where every duck was at the start of the last ticks, for the rollback.
/// A ring of `capacity` entries of `duck_count` `(progress, lateral)` pairs.
#[derive(Clone, Debug, Default, PartialEq)]
struct History {
    samples: Vec<f64>,
    capacity: usize,
    /// Entries written so far, at most `capacity`.
    len: usize,
    /// Slot of the next entry.
    next: usize,
}

impl History {
    fn push(&mut self, ducks: &[DuckPhysicsState]) {
        if self.capacity == 0 {
            return;
        }
        let width = ducks.len() * 2;
        if self.samples.len() != self.capacity * width {
            self.samples = Vec::from_iter(core::iter::repeat_n(0.0, self.capacity * width));
            self.len = 0;
            self.next = 0;
        }
        let base = self.next * width;
        for (index, duck) in ducks.iter().enumerate() {
            self.samples[base + index * 2] = duck.progress;
            self.samples[base + index * 2 + 1] = duck.lateral_offset;
        }
        self.next = (self.next + 1) % self.capacity;
        self.len = (self.len + 1).min(self.capacity);
    }

    /// `(progress, lateral)` of duck `index`, `back` entries before the
    /// newest one (clamped to the oldest entry kept).
    fn sample(&self, back: usize, index: usize, duck_count: usize) -> Option<(f64, f64)> {
        if self.len == 0 {
            return None;
        }
        let back = back.min(self.len - 1);
        let entry = (self.next + self.capacity - 1 - back) % self.capacity;
        let base = entry * duck_count * 2 + index * 2;
        Some((self.samples[base], self.samples[base + 1]))
    }
}

/// The river events of one race.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct RiverState {
    pub events: Vec<RiverEvent>,
    /// The leader's progress at the start of the current tick.
    leader_progress: f64,
    /// Lobby size.
    duck_count: usize,
    /// Kept only while a rollback is still to come.
    history: History,
    /// A swap or a rewind moved ducks on the current tick.
    moved_ducks: bool,
}

impl RiverState {
    /// `true` on a tick where the river itself moved ducks (the UFO's swap,
    /// every tick of a rollback). The step uses it to make rockets lose a
    /// target that was carried behind them.
    #[must_use]
    pub const fn moved_ducks(&self) -> bool {
        self.moved_ducks
    }

    /// `true` while a rollback carries the ducks back along their paths.
    /// They pass through each other then: the step skips collisions.
    #[must_use]
    pub fn rewinding(&self) -> bool {
        self.events.iter().any(|event| {
            event.kind == RiverEventKind::Rollback && event.phase == RiverPhase::Active
        })
    }
}

fn duration_seconds(kind: RiverEventKind) -> f64 {
    match kind {
        RiverEventKind::FlashFlood => river_balance::flash_flood::DURATION_SECONDS,
        RiverEventKind::Whirlpool => river_balance::whirlpool::DURATION_SECONDS,
        RiverEventKind::Gust => river_balance::gust::DURATION_SECONDS,
        RiverEventKind::BreadRain => river_balance::bread_rain::DURATION_SECONDS,
        RiverEventKind::Crocodile => river_balance::crocodile::DURATION_SECONDS,
        RiverEventKind::MotherDuck => river_balance::mother_duck::DURATION_SECONDS,
        RiverEventKind::TicketP0 => {
            river_balance::ticket_p0::FUSE_SECONDS + river_balance::ticket_p0::PENALTY_SECONDS
        }
        RiverEventKind::Quacken => river_balance::quacken::DURATION_SECONDS,
        RiverEventKind::Ufo => river_balance::ufo::DURATION_SECONDS,
        RiverEventKind::Rollback => river_balance::rollback::DURATION_SECONDS,
    }
}

fn seconds_to_ticks(seconds: f64, tick_rate: u32) -> u32 {
    let ticks = js_round(seconds * f64::from(tick_rate));
    assert!(
        (0.0..=f64::from(u32::MAX)).contains(&ticks),
        "river event duration out of range"
    );
    #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
    let ticks = ticks as u32;
    ticks
}

fn ticks_to_seconds(ticks: u32, tick_rate: u32) -> f64 {
    f64::from(ticks) / f64::from(tick_rate)
}

/// One kind from a weight table, skipping `exclude`.
fn pick_weighted(
    rng: &mut crate::rng::DeterministicRng,
    weights: &[(RiverEventKind, u32)],
    exclude: Option<RiverEventKind>,
) -> RiverEventKind {
    let allowed = |kind: RiverEventKind| Some(kind) != exclude;
    let total: u32 = weights
        .iter()
        .filter(|(kind, _)| allowed(*kind))
        .map(|(_, weight)| *weight)
        .sum();
    let mut roll = u32::try_from(rng.index(total as usize)).expect("roll fits in u32");
    for &(kind, weight) in weights {
        if !allowed(kind) {
            continue;
        }
        if roll < weight {
            return kind;
        }
        roll -= weight;
    }
    unreachable!("the roll is below the total weight")
}

/// Rolls the race's two events from the seed. `duck_count` is the lobby size.
#[must_use]
pub fn create_river_state(seed: &str, duck_count: usize) -> RiverState {
    if crate::TS_COMPAT || duck_count < 2 {
        return RiverState::default();
    }
    let mut rng = create_race_rng(seed, "river-events");
    let mid = pick_weighted(&mut rng, &river_balance::MID_WEIGHTS, None);
    // A different kind for the second event.
    let late = pick_weighted(&mut rng, &river_balance::LATE_WEIGHTS, Some(mid));
    let mut events = Vec::with_capacity(2);
    for (kind, range) in [
        (mid, river_balance::MID_TRIGGER),
        (late, river_balance::LATE_TRIGGER),
    ] {
        let trigger_progress = rng.range(range.0, range.1);
        let draws = (0..duck_count).map(|_| rng.next_f64()).collect();
        // Fisher-Yates over the duck slots.
        let mut order: Vec<usize> = (0..duck_count).collect();
        for last in (1..duck_count).rev() {
            order.swap(last, rng.index(last + 1));
        }
        events.push(RiverEvent {
            kind,
            trigger_progress,
            phase: RiverPhase::Pending,
            start_tick: 0,
            end_tick: 0,
            multipliers: Vec::new(),
            draws,
            order,
            marked: Vec::new(),
            tickets: Vec::new(),
            blow_tick: 0,
            blown: false,
            pairs: Vec::new(),
            swap_tick: 0,
            swapped: false,
            chase_target: None,
            chase_beat_tick: 0,
            pace: 0.0,
            anchor: 0.0,
            line: Vec::new(),
            columns: Vec::new(),
        });
    }
    let has_rollback = events
        .iter()
        .any(|event| event.kind == RiverEventKind::Rollback);
    let history = History {
        capacity: if has_rollback {
            seconds_to_ticks(
                river_balance::rollback::REWIND_SECONDS,
                crate::config::core_balance::TICK_RATE,
            ) as usize
                + 1
        } else {
            0
        },
        ..History::default()
    };
    RiverState {
        events,
        leader_progress: 0.0,
        duck_count,
        history,
        moved_ducks: false,
    }
}

/// The multipliers an event fixes when it starts (all 1 for the kinds that
/// compute theirs every tick).
fn start_multipliers(event: &RiverEvent, ducks: &[DuckPhysicsState]) -> Vec<f64> {
    let count = ducks.len();
    ducks
        .iter()
        .enumerate()
        .map(|(index, duck)| {
            if duck.finished {
                return 1.0;
            }
            let rank = duck.current_rank as usize;
            match event.kind {
                RiverEventKind::Whirlpool => river_balance::whirlpool::DRAG
                    .get(rank.saturating_sub(1))
                    .copied()
                    .unwrap_or(1.0),
                RiverEventKind::Gust => {
                    river_balance::gust::MINIMUM_MULTIPLIER
                        + (river_balance::gust::MAXIMUM_MULTIPLIER
                            - river_balance::gust::MINIMUM_MULTIPLIER)
                            * event.draws[index]
                }
                RiverEventKind::BreadRain => {
                    // Ranks in the back half: the last duck gets the full
                    // multiplier, fading to 1 at the middle of the field.
                    let half = count / 2;
                    if rank <= half || count <= half {
                        1.0
                    } else {
                        let steps =
                            f64::from(u32::try_from(count - half).expect("lobby fits in u32"));
                        let depth =
                            f64::from(u32::try_from(rank - half).expect("rank fits in u32"));
                        1.0 + (river_balance::bread_rain::MAXIMUM_MULTIPLIER - 1.0) * depth / steps
                    }
                }
                _ => 1.0,
            }
        })
        .collect()
}

/// The duck slots still racing, in the event's seeded order.
fn racing_in_order(event: &RiverEvent, ducks: &[DuckPhysicsState]) -> Vec<usize> {
    event
        .order
        .iter()
        .copied()
        .filter(|&index| !ducks[index].finished)
        .collect()
}

/// Picks, when an event is announced, the ducks it will single out (the
/// Quacken's catch, the UFO's pairs, the first ticket holders) and reports
/// them, so that the warning can show who is in for it.
fn mark_event(
    event: &mut RiverEvent,
    index: usize,
    ducks: &[DuckPhysicsState],
    transitions: &mut Vec<RiverTransition>,
) {
    let racing = racing_in_order(event, ducks);
    match event.kind {
        RiverEventKind::Quacken => {
            #[allow(
                clippy::cast_possible_truncation,
                clippy::cast_sign_loss,
                clippy::cast_precision_loss
            )]
            let share =
                js_round(racing.len() as f64 / river_balance::quacken::DUCKS_PER_GRAB) as usize;
            let grabbed = share
                .max(river_balance::quacken::MINIMUM_GRABBED)
                .min(racing.len());
            event.marked = racing[..grabbed].to_vec();
        }
        RiverEventKind::TicketP0 => {
            let count = if ducks.len() >= river_balance::ticket_p0::SECOND_TICKET_FROM_DUCKS {
                2
            } else {
                1
            };
            // A ticket needs somebody else to go to.
            let count = count.min(racing.len().saturating_sub(1));
            event.marked = racing[..count].to_vec();
        }
        RiverEventKind::Ufo => {
            let pairs = if ducks.len() >= river_balance::ufo::SECOND_PAIR_FROM_DUCKS {
                2
            } else {
                1
            };
            // The racing ducks from first to last.
            let mut running: Vec<usize> = racing.clone();
            running.sort_by_key(|&duck| ducks[duck].current_rank);
            #[allow(
                clippy::cast_possible_truncation,
                clippy::cast_sign_loss,
                clippy::cast_precision_loss
            )]
            let distance =
                (js_round(running.len() as f64 * river_balance::ufo::PAIR_DISTANCE_SHARE) as usize)
                    .clamp(1, running.len().saturating_sub(1).max(1));
            for &first in &racing {
                if event.pairs.len() == pairs {
                    break;
                }
                let taken = |duck: usize, pairs: &[(usize, usize)]| {
                    pairs.iter().any(|&(a, b)| a == duck || b == duck)
                };
                if taken(first, &event.pairs) {
                    continue;
                }
                let place = running
                    .iter()
                    .position(|&duck| duck == first)
                    .expect("a racing duck has a place");
                // The partner is `distance` places ahead or behind, by the seed.
                let ahead = place.checked_sub(distance);
                let behind = Some(place + distance).filter(|&other| other < running.len());
                let choices = if event.draws[first] < 0.5 {
                    [ahead, behind]
                } else {
                    [behind, ahead]
                };
                let Some(second) = choices
                    .into_iter()
                    .flatten()
                    .map(|other| running[other])
                    .find(|&other| !taken(other, &event.pairs))
                else {
                    continue;
                };
                event.pairs.push((first, second));
            }
        }
        _ => {}
    }
    let marks: Vec<(usize, Option<usize>)> = if event.kind == RiverEventKind::Ufo {
        event
            .pairs
            .iter()
            .map(|&(first, second)| (first, Some(second)))
            .collect()
    } else {
        event.marked.iter().map(|&duck| (duck, None)).collect()
    };
    for (source, target) in marks {
        transitions.push(RiverTransition::Beat {
            index,
            beat: RiverBeat::Mark,
            source: Some(source),
            target,
            value: river_balance::WARNING_SECONDS,
        });
    }
}

/// Sets an event up on its first active tick and reports its opening beats.
fn start_event(
    event: &mut RiverEvent,
    index: usize,
    ducks: &[DuckPhysicsState],
    tick_rate: u32,
    transitions: &mut Vec<RiverTransition>,
) {
    event.multipliers = start_multipliers(event, ducks);
    let racing = racing_in_order(event, ducks);
    // A duck that finished during the warning is out of the river's reach.
    event.marked.retain(|&duck| !ducks[duck].finished);
    event
        .pairs
        .retain(|&(first, second)| !ducks[first].finished && !ducks[second].finished);
    match event.kind {
        RiverEventKind::Quacken => {
            for &duck in &event.marked {
                let flung = event.draws[duck] < 0.5;
                let multiplier = if flung {
                    river_balance::quacken::FLING_MULTIPLIER
                } else {
                    river_balance::quacken::SLAM_MULTIPLIER
                };
                event.multipliers[duck] = multiplier;
                transitions.push(RiverTransition::Beat {
                    index,
                    beat: if flung {
                        RiverBeat::Fling
                    } else {
                        RiverBeat::Slam
                    },
                    source: Some(duck),
                    target: None,
                    value: multiplier,
                });
            }
        }
        RiverEventKind::TicketP0 => {
            event.blow_tick = event.start_tick.saturating_add(seconds_to_ticks(
                river_balance::ticket_p0::FUSE_SECONDS,
                tick_rate,
            ));
            let cooldown =
                seconds_to_ticks(river_balance::ticket_p0::PASS_COOLDOWN_SECONDS, tick_rate);
            // A ticket needs somebody else to go to.
            let count = event.marked.len().min(racing.len().saturating_sub(1));
            for &holder in &event.marked[..count] {
                event.tickets.push(Ticket {
                    holder,
                    received_from: None,
                    pass_from_tick: event.start_tick.saturating_add(cooldown),
                });
                transitions.push(RiverTransition::Beat {
                    index,
                    beat: RiverBeat::Assign,
                    source: Some(holder),
                    target: None,
                    value: river_balance::ticket_p0::FUSE_SECONDS,
                });
            }
        }
        RiverEventKind::Ufo => {
            event.swap_tick = event.end_tick.saturating_sub(seconds_to_ticks(
                river_balance::ufo::DROP_SECONDS,
                tick_rate,
            ));
            for &(first, second) in &event.pairs {
                transitions.push(RiverTransition::Beat {
                    index,
                    beat: RiverBeat::Abduct,
                    source: Some(first),
                    target: Some(second),
                    value: 0.0,
                });
            }
        }
        RiverEventKind::MotherDuck => {
            let count = f64::from(u32::try_from(racing.len()).expect("lobby fits in u32"));
            let mean = |value: &dyn Fn(&DuckPhysicsState) -> f64| {
                if racing.is_empty() {
                    0.0
                } else {
                    racing.iter().map(|&duck| value(&ducks[duck])).sum::<f64>() / count
                }
            };
            event.pace = mean(&|duck| duck.speed);
            event.anchor = mean(&|duck| duck.progress);
            // The order is kept; the gaps shrink.
            event.line = ducks
                .iter()
                .map(|duck| river_balance::mother_duck::GAP_SHARE * (duck.progress - event.anchor))
                .collect();
            event.columns = ducks
                .iter()
                .map(|duck| {
                    if duck.current_rank % 2 == 1 {
                        -river_balance::mother_duck::COLUMN_OFFSET
                    } else {
                        river_balance::mother_duck::COLUMN_OFFSET
                    }
                })
                .collect();
        }
        RiverEventKind::Rollback => {
            transitions.push(RiverTransition::Beat {
                index,
                beat: RiverBeat::Rewind,
                source: None,
                target: None,
                value: river_balance::rollback::REWIND_SECONDS,
            });
        }
        RiverEventKind::FlashFlood
        | RiverEventKind::Whirlpool
        | RiverEventKind::Gust
        | RiverEventKind::BreadRain
        | RiverEventKind::Crocodile => {}
    }
}

/// The duck a ticket would go to from `holder`: the nearest racing duck that
/// holds no ticket and is not the one it came from. With `in_reach`, only a
/// duck in contact.
fn ticket_receiver(
    event: &RiverEvent,
    ticket: &Ticket,
    ducks: &[DuckPhysicsState],
    in_reach: bool,
) -> Option<usize> {
    let holder = &ducks[ticket.holder];
    let mut best: Option<(f64, f64, usize)> = None;
    for (index, duck) in ducks.iter().enumerate() {
        if duck.finished
            || Some(index) == ticket.received_from
            || event.tickets.iter().any(|other| other.holder == index)
        {
            continue;
        }
        let progress_gap = abs(duck.progress - holder.progress);
        let lateral_gap = abs(duck.lateral_offset - holder.lateral_offset);
        if in_reach
            && (progress_gap >= river_balance::ticket_p0::PASS_PROGRESS_RADIUS
                || lateral_gap >= river_balance::ticket_p0::PASS_LATERAL_RADIUS)
        {
            continue;
        }
        let closer = best.is_none_or(|(best_progress, best_lateral, _)| {
            progress_gap < best_progress
                || (progress_gap == best_progress && lateral_gap < best_lateral)
        });
        if closer {
            best = Some((progress_gap, lateral_gap, index));
        }
    }
    best.map(|(_, _, index)| index)
}

/// One tick of a running event: passes and the blow of the tickets, the
/// UFO's swap, the crocodile's target, the rollback's rewind.
fn run_event(
    event: &mut RiverEvent,
    index: usize,
    ducks: &mut [DuckPhysicsState],
    history: &History,
    tick: u32,
    tick_rate: u32,
    transitions: &mut Vec<RiverTransition>,
) -> bool {
    let mut moved = false;
    match event.kind {
        RiverEventKind::TicketP0 => {
            if event.blown {
                return false;
            }
            if tick >= event.blow_tick {
                event.blown = true;
                // A duck that has finished is out of the river's reach.
                event
                    .tickets
                    .retain(|ticket| !ducks[ticket.holder].finished);
                for ticket in &event.tickets {
                    transitions.push(RiverTransition::Beat {
                        index,
                        beat: RiverBeat::Blow,
                        source: Some(ticket.holder),
                        target: None,
                        value: river_balance::ticket_p0::PENALTY_SECONDS,
                    });
                }
                return false;
            }
            let cooldown =
                seconds_to_ticks(river_balance::ticket_p0::PASS_COOLDOWN_SECONDS, tick_rate);
            for slot in 0..event.tickets.len() {
                let ticket = &event.tickets[slot];
                if tick < ticket.pass_from_tick || ducks[ticket.holder].finished {
                    continue;
                }
                let Some(receiver) = ticket_receiver(event, ticket, ducks, true) else {
                    continue;
                };
                let giver = ticket.holder;
                event.tickets[slot] = Ticket {
                    holder: receiver,
                    received_from: Some(giver),
                    pass_from_tick: tick.saturating_add(cooldown),
                };
                transitions.push(RiverTransition::Beat {
                    index,
                    beat: RiverBeat::Pass,
                    source: Some(giver),
                    target: Some(receiver),
                    value: ticks_to_seconds(event.blow_tick - tick, tick_rate),
                });
            }
        }
        RiverEventKind::Ufo => {
            if event.swapped || tick < event.swap_tick {
                return false;
            }
            event.swapped = true;
            for &(first, second) in &event.pairs {
                if ducks[first].finished || ducks[second].finished {
                    continue;
                }
                let gain = ducks[second].progress - ducks[first].progress;
                let (progress, lateral, desired) = (
                    ducks[first].progress,
                    ducks[first].lateral_offset,
                    ducks[first].desired_lateral_offset,
                );
                ducks[first].progress = ducks[second].progress;
                ducks[first].lateral_offset = ducks[second].lateral_offset;
                ducks[first].desired_lateral_offset = ducks[second].desired_lateral_offset;
                ducks[second].progress = progress;
                ducks[second].lateral_offset = lateral;
                ducks[second].desired_lateral_offset = desired;
                // Nothing between the two places is crossed.
                ducks[first].previous_progress = ducks[first].progress;
                ducks[second].previous_progress = ducks[second].progress;
                moved = true;
                transitions.push(RiverTransition::Beat {
                    index,
                    beat: RiverBeat::Swap,
                    source: Some(first),
                    target: Some(second),
                    value: gain,
                });
            }
        }
        RiverEventKind::Crocodile => {
            let last = ducks
                .iter()
                .enumerate()
                .filter(|(_, duck)| !duck.finished)
                .max_by_key(|(_, duck)| duck.current_rank)
                .map(|(duck, _)| duck);
            let gap = seconds_to_ticks(river_balance::crocodile::CHASE_BEAT_GAP_SECONDS, tick_rate);
            let due =
                event.chase_target.is_none() || tick.saturating_sub(event.chase_beat_tick) >= gap;
            if last.is_some() && last != event.chase_target && due {
                event.chase_target = last;
                event.chase_beat_tick = tick;
                transitions.push(RiverTransition::Beat {
                    index,
                    beat: RiverBeat::Chase,
                    source: last,
                    target: None,
                    value: river_balance::crocodile::LAST_MULTIPLIER,
                });
            }
        }
        RiverEventKind::Rollback => {
            let length = event.end_tick.saturating_sub(event.start_tick).max(1);
            let step = (tick - event.start_tick + 1).min(length);
            let rewind = seconds_to_ticks(river_balance::rollback::REWIND_SECONDS, tick_rate);
            // Entries to go back: the whole rewind on the event's last tick.
            #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
            let back = js_round(f64::from(rewind) * f64::from(step) / f64::from(length)) as usize;
            let count = ducks.len();
            for (duck_index, duck) in ducks.iter_mut().enumerate() {
                if duck.finished {
                    continue;
                }
                if let Some((progress, lateral)) = history.sample(back, duck_index, count) {
                    duck.progress = progress;
                    duck.lateral_offset = lateral;
                    duck.previous_progress = progress;
                    moved = true;
                }
            }
        }
        RiverEventKind::MotherDuck => {
            event.anchor += event.pace / f64::from(tick_rate);
        }
        RiverEventKind::FlashFlood
        | RiverEventKind::Whirlpool
        | RiverEventKind::Gust
        | RiverEventKind::BreadRain
        | RiverEventKind::Quacken => {}
    }
    moved
}

/// Advances the events at the start of tick `tick` (before the ducks move)
/// and returns what changed, in schedule order. The UFO's swap and the
/// rollback's rewind move ducks here.
pub fn tick_river(
    state: &mut RiverState,
    ducks: &mut [DuckPhysicsState],
    tick: u32,
    tick_rate: u32,
) -> Vec<RiverTransition> {
    let mut transitions = Vec::new();
    if state.events.is_empty() {
        return transitions;
    }
    state.leader_progress = ducks.iter().map(|duck| duck.progress).fold(0.0, js_max);
    state.moved_ducks = false;
    let RiverState {
        events,
        leader_progress,
        history,
        moved_ducks,
        ..
    } = state;
    // The rollback replays where the ducks were before it started.
    if events.iter().any(|event| {
        event.kind == RiverEventKind::Rollback
            && matches!(event.phase, RiverPhase::Pending | RiverPhase::Warning)
    }) {
        history.push(ducks);
    }
    let warning_ticks = seconds_to_ticks(river_balance::WARNING_SECONDS, tick_rate);
    // One event at a time: a later event waits for the earlier one to end.
    let mut busy = false;
    for (index, event) in events.iter_mut().enumerate() {
        match event.phase {
            RiverPhase::Pending => {
                if !busy && *leader_progress >= event.trigger_progress {
                    event.phase = RiverPhase::Warning;
                    event.start_tick = tick.saturating_add(warning_ticks);
                    event.end_tick = event
                        .start_tick
                        .saturating_add(seconds_to_ticks(duration_seconds(event.kind), tick_rate));
                    transitions.push(RiverTransition::Warned { index });
                    mark_event(event, index, ducks, &mut transitions);
                }
            }
            RiverPhase::Warning => {
                if tick >= event.start_tick {
                    event.phase = RiverPhase::Active;
                    transitions.push(RiverTransition::Started { index });
                    start_event(event, index, ducks, tick_rate, &mut transitions);
                }
            }
            RiverPhase::Active => {
                if tick >= event.end_tick {
                    event.phase = RiverPhase::Over;
                    transitions.push(RiverTransition::Ended { index });
                }
            }
            RiverPhase::Over => {}
        }
        if event.phase == RiverPhase::Active
            && run_event(
                event,
                index,
                ducks,
                history,
                tick,
                tick_rate,
                &mut transitions,
            )
        {
            *moved_ducks = true;
        }
        busy = busy || matches!(event.phase, RiverPhase::Warning | RiverPhase::Active);
    }
    transitions
}

/// The river's speed multiplier for duck `index` on this tick.
/// `current_multiplier` is the track current under the duck: Mother Duck
/// cancels it, so that every duck really moves at one pace.
#[must_use]
pub fn river_speed_multiplier(
    state: &RiverState,
    duck: &DuckPhysicsState,
    index: usize,
    current_multiplier: f64,
) -> f64 {
    let mut multiplier = 1.0;
    for event in &state.events {
        if event.phase != RiverPhase::Active {
            continue;
        }
        multiplier *= match event.kind {
            RiverEventKind::FlashFlood => {
                let gap = js_max(0.0, state.leader_progress - duck.progress);
                1.0 + js_min(
                    river_balance::flash_flood::MAXIMUM_BONUS,
                    gap * river_balance::flash_flood::GAIN_PER_PROGRESS,
                )
            }
            RiverEventKind::Crocodile => {
                // Finished ducks rank ahead of every racing duck, so the
                // lobby's last rank is the last duck still racing.
                let rank = duck.current_rank as usize;
                if rank == state.duck_count {
                    river_balance::crocodile::LAST_MULTIPLIER
                } else if rank + 1 == state.duck_count
                    && state.duck_count >= river_balance::crocodile::SECOND_LAST_FROM_DUCKS
                {
                    river_balance::crocodile::SECOND_LAST_MULTIPLIER
                } else {
                    1.0
                }
            }
            RiverEventKind::MotherDuck => {
                // The duck swims at the pack's pace, faster or slower by how
                // far it is from its place in the line.
                let own_pace = duck.speed * current_multiplier;
                let place = event.anchor + event.line.get(index).copied().unwrap_or(0.0);
                if own_pace > 0.0 && event.pace > 0.0 {
                    let closing = js_clamp(
                        1.0 + river_balance::mother_duck::CLOSING_GAIN * (place - duck.progress),
                        river_balance::mother_duck::MINIMUM_PACE_SHARE,
                        river_balance::mother_duck::MAXIMUM_PACE_SHARE,
                    );
                    js_min(
                        event.pace / own_pace,
                        river_balance::mother_duck::MAXIMUM_CORRECTION,
                    ) * closing
                } else {
                    1.0
                }
            }
            RiverEventKind::TicketP0 => {
                if event.tickets.iter().any(|ticket| ticket.holder == index) {
                    if event.blown {
                        river_balance::ticket_p0::PENALTY_MULTIPLIER
                    } else {
                        river_balance::ticket_p0::HOLDER_MULTIPLIER
                    }
                } else {
                    1.0
                }
            }
            // The ducks stand still while `tick_river` carries them back.
            RiverEventKind::Rollback => 0.0,
            RiverEventKind::Ufo => 1.0,
            RiverEventKind::Whirlpool
            | RiverEventKind::Gust
            | RiverEventKind::BreadRain
            | RiverEventKind::Quacken => event.multipliers.get(index).copied().unwrap_or(1.0),
        };
    }
    multiplier
}

/// Where the river wants duck `index` to steer on this tick, if anywhere:
/// into Mother Duck's two columns, or (holding a Ticket P0) at the nearest
/// duck it could pass the ticket to.
#[must_use]
pub fn river_lateral_target(
    state: &RiverState,
    ducks: &[DuckPhysicsState],
    index: usize,
) -> Option<f64> {
    for event in &state.events {
        if event.phase != RiverPhase::Active {
            continue;
        }
        match event.kind {
            RiverEventKind::MotherDuck => {
                return event.columns.get(index).copied();
            }
            RiverEventKind::TicketP0 if !event.blown => {
                let ticket = event.tickets.iter().find(|ticket| ticket.holder == index)?;
                return ticket_receiver(event, ticket, ducks, false)
                    .map(|receiver| ducks[receiver].lateral_offset);
            }
            _ => {}
        }
    }
    None
}

/// Writes the event of one transition to the race's event stream.
pub fn emit_river_transition(
    state: &RiverState,
    ducks: &[DuckPhysicsState],
    transition: &RiverTransition,
    tick_rate: u32,
    emit: &mut Emitter<'_>,
) {
    let slot_of = |index: usize| u32::try_from(index).expect("slot fits in u32");
    match *transition {
        RiverTransition::Warned { index } => {
            let event = &state.events[index];
            emit.emit(
                EventKind::RiverEventWarning(RiverEventWarningMeta {
                    kind: event.kind,
                    slot: slot_of(index),
                    start_tick: event.start_tick,
                    warning_seconds: river_balance::WARNING_SECONDS,
                    duration_seconds: duration_seconds(event.kind),
                }),
                None,
                None,
            );
        }
        RiverTransition::Started { index } => {
            let event = &state.events[index];
            // Mother Duck, the UFO and the rollback act on everybody alike.
            let lists_effects = !matches!(
                event.kind,
                RiverEventKind::MotherDuck | RiverEventKind::Ufo | RiverEventKind::Rollback
            );
            let effects = ducks
                .iter()
                .enumerate()
                .filter(|(_, duck)| lists_effects && !duck.finished)
                .map(|(duck_index, duck)| RiverEventEffect {
                    player_id: duck.player_id.clone(),
                    multiplier: river_speed_multiplier(state, duck, duck_index, 1.0),
                })
                .filter(|effect| effect.multiplier != 1.0)
                .collect();
            emit.emit(
                EventKind::RiverEventStarted(RiverEventStartedMeta {
                    kind: event.kind,
                    slot: slot_of(index),
                    end_tick: event.end_tick,
                    duration_seconds: ticks_to_seconds(
                        event.end_tick - event.start_tick,
                        tick_rate,
                    ),
                    effects,
                }),
                None,
                None,
            );
        }
        RiverTransition::Ended { index } => {
            emit.emit(
                EventKind::RiverEventEnded(RiverEventEndedMeta {
                    kind: state.events[index].kind,
                    slot: slot_of(index),
                }),
                None,
                None,
            );
        }
        RiverTransition::Beat {
            index,
            beat,
            source,
            target,
            value,
        } => {
            let source = source.map(|duck| ducks[duck].player_id.clone());
            let target = target.map(|duck| ducks[duck].player_id.clone());
            emit.emit(
                EventKind::RiverEventBeat(RiverEventBeatMeta {
                    kind: state.events[index].kind,
                    slot: slot_of(index),
                    beat,
                    value,
                }),
                source.as_ref(),
                target.as_ref(),
            );
        }
    }
}
