//! `race-cli balance fairness`: do ducks in identical conditions have
//! identical odds?
//!
//! Every race is a lobby of ducks with the same (default) setup: ids `01`,
//! `02`, ... in the same order, no loadouts, the production pickup config,
//! the NORMAL card (the last two lose). Only the seed changes. The report
//! counts, per roster slot, how often the duck wins, finishes last and
//! finishes in the bottom two, tests each count against the uniform
//! distribution, and repeats the bottom-two test for the races of each
//! mid-race river event. It also counts races that hit the tick limit and
//! results that are not a full, duplicate-free ranking.

use std::collections::BTreeMap;
use std::fmt::Write as _;

use anyhow::{Result, anyhow};
use race_core::sim::{SimOptions, create_simulation, result_from_simulation, step_simulation};
use race_protocol::config::RaceConfigInput;
use race_protocol::events::RiverEventKind;
use rayon::prelude::*;
use serde_json::json;

use crate::corpus::SplitMix64;

/// Root of the fairness seeds (`"FAIRNESS"`).
const ROOT_SEED: u64 = 0x4641_4952_4E45_5353;

struct Outcome {
    /// Roster slot of each finishing place, first to last.
    order: Vec<usize>,
    mid: Option<RiverEventKind>,
    late: Option<RiverEventKind>,
    timed_out: bool,
    finish_ticks: u32,
    /// Roster slots a river event picked, by what it picked them for.
    picks: Vec<(&'static str, usize)>,
}

fn run_case(index: u64, players: usize, mid: Option<RiverEventKind>) -> Result<Option<Outcome>> {
    // `index` already includes `--offset`.
    let mut rng = SplitMix64::new(ROOT_SEED ^ index.wrapping_mul(0x9E37_79B9_7F4A_7C15));
    let seed: String = (0..4).map(|_| format!("{:016x}", rng.next_u64())).collect();
    let roster: Vec<serde_json::Value> = (1..=players)
        .map(|slot| json!({"playerId": format!("{slot:02}"), "name": format!("Duck {slot}")}))
        .collect();
    let value = json!({
        "raceId": format!("fairness-{index}"),
        "seed": seed,
        "players": roster,
        "chaosConfig": {"type": "NORMAL", "targetPlayerId": null},
        "pickupConfig": {
            "enabled": true,
            "goldenBoxEnabled": true,
            "hazardsEnabled": true,
            "positionAwareLoot": true,
            "spawnMultiplier": 1.25,
            "regularPickupCap": 3,
            "autoItemsEnabled": true,
            "forceGoldenBox": false,
            "disabledItems": [],
        },
    });
    let input: RaceConfigInput = serde_json::from_value(value)?;
    let config = input
        .resolve()
        .map_err(|error| anyhow!("case {index}: resolve: {error:?}"))?;
    let mut sim = create_simulation(
        config,
        SimOptions {
            record_events: false,
            ..SimOptions::default()
        },
        None,
    );
    // `--mid KIND`: the events of a race are drawn when it is created, so a
    // race with another mid-race event is skipped before it is simulated.
    if let Some(wanted) = mid
        && sim.river.events.first().map(|event| event.kind) != Some(wanted)
    {
        return Ok(None);
    }
    let max_ticks = race_core::config::maximum_ticks(sim.config.tick_rate);
    while !sim.finished && sim.tick < max_ticks {
        step_simulation(&mut sim, None);
    }
    let timed_out = sim.ducks.iter().any(|duck| !duck.finished);
    if timed_out {
        // No standings to count: the report says how many races did this.
        return Ok(Some(Outcome {
            order: Vec::new(),
            mid: None,
            late: None,
            timed_out,
            finish_ticks: sim.tick,
            picks: Vec::new(),
        }));
    }
    let result = result_from_simulation(&sim).map_err(|error| anyhow!("case {index}: {error}"))?;
    let order = result
        .standings
        .iter()
        .map(|entry| {
            entry
                .player_id
                .as_str()
                .parse::<usize>()
                .map(|id| id - 1)
                .map_err(|error| anyhow!("case {index}: id: {error}"))
        })
        .collect::<Result<Vec<_>>>()?;
    let slot_of = |duck: usize| -> Result<usize> {
        sim.ducks[duck]
            .player_id
            .as_str()
            .parse::<usize>()
            .map(|id| id - 1)
            .map_err(|error| anyhow!("case {index}: id: {error}"))
    };
    let mut picks = Vec::new();
    for event in &sim.river.events {
        match event.kind {
            RiverEventKind::TicketP0 => {
                for &duck in &event.marked {
                    picks.push(("TICKET_P0: handed the ticket first", slot_of(duck)?));
                }
                if event.blown {
                    for ticket in &event.tickets {
                        picks.push(("TICKET_P0: holding it at the blow", slot_of(ticket.holder)?));
                    }
                }
            }
            RiverEventKind::Quacken => {
                for &duck in &event.marked {
                    picks.push(("QUACKEN: grabbed", slot_of(duck)?));
                    if event
                        .multipliers
                        .get(duck)
                        .is_some_and(|multiplier| *multiplier < 1.0)
                    {
                        picks.push(("QUACKEN: slammed", slot_of(duck)?));
                    }
                }
            }
            RiverEventKind::Ufo => {
                for &(first, second) in &event.pairs {
                    picks.push(("UFO: abducted", slot_of(first)?));
                    picks.push(("UFO: abducted", slot_of(second)?));
                }
            }
            _ => {}
        }
    }
    Ok(Some(Outcome {
        picks,
        order,
        mid: sim.river.events.first().map(|event| event.kind),
        late: sim.river.events.get(1).map(|event| event.kind),
        timed_out,
        finish_ticks: sim.tick,
    }))
}

/// Standard normal upper tail (Abramowitz and Stegun 26.2.17, error < 7.5e-8).
fn normal_upper_tail(z: f64) -> f64 {
    let t = 1.0 / (1.0 + 0.231_641_9 * z.abs());
    let poly = t
        * (0.319_381_530
            + t * (-0.356_563_782
                + t * (1.781_477_937 + t * (-1.821_255_978 + t * 1.330_274_429))));
    let tail = (-z * z / 2.0).exp() / (2.0 * std::f64::consts::PI).sqrt() * poly;
    if z >= 0.0 { tail } else { 1.0 - tail }
}

/// Approximate p-value of a chi-square statistic (Wilson-Hilferty).
fn chi_square_p(statistic: f64, df: f64) -> f64 {
    let k = 2.0 / (9.0 * df);
    let z = ((statistic / df).cbrt() - (1.0 - k)) / k.sqrt();
    normal_upper_tail(z)
}

/// Chi-square of `counts` against equal shares, when every trial marks
/// `marked` different cells out of `counts.len()` (1: a plain multinomial).
/// Marking several cells per trial lowers the variance of each count; the
/// statistic is scaled so that it is chi-square with `cells - 1` degrees
/// of freedom again.
fn uniformity(counts: &[u64], marked: usize) -> (f64, f64) {
    let cells = counts.len() as f64;
    uniformity_scaled(counts, (cells - 1.0) / (cells - marked as f64))
}

/// [`uniformity`] with the variance correction given: `scale` is
/// `(cells - 1) * sum(k) / sum(k * (cells - k))` over the trials, `k` being
/// the number of different cells a trial marks (it may vary by trial).
fn uniformity_scaled(counts: &[u64], scale: f64) -> (f64, f64) {
    let cells = counts.len() as f64;
    let total: u64 = counts.iter().sum();
    let expected = total as f64 / cells;
    let raw: f64 = counts
        .iter()
        .map(|&count| (count as f64 - expected).powi(2) / expected)
        .sum();
    let statistic = raw * scale;
    (statistic, chi_square_p(statistic, cells - 1.0))
}

/// `balance fairness --races N --players P`: the markdown report.
///
/// With `mid`, only the races whose mid-race event is that kind are simulated
/// and counted (`races` is then the number of seeds looked at).
pub fn run(races: u64, players: usize, offset: u64, mid: Option<&str>) -> Result<String> {
    let mid = match mid {
        None => None,
        Some(name) => Some(
            RiverEventKind::ALL
                .iter()
                .copied()
                .find(|kind| kind.as_str() == name)
                .ok_or_else(|| anyhow!("--mid: unknown river event {name}"))?,
        ),
    };
    if players < 3 {
        return Err(anyhow!("fairness needs at least 3 ducks"));
    }
    if races == 0 {
        return Err(anyhow!("fairness needs at least 1 race"));
    }
    let end = offset
        .checked_add(races)
        .ok_or_else(|| anyhow!("--offset + --races is past the last seed index"))?;
    let outcomes: Vec<Result<Option<Outcome>>> = (offset..end)
        .into_par_iter()
        .map(|index| run_case(index, players, mid))
        .collect();
    let outcomes: Vec<Outcome> = outcomes
        .into_iter()
        .collect::<Result<Vec<_>>>()?
        .into_iter()
        .flatten()
        .collect();
    if outcomes.is_empty() {
        return Err(anyhow!("no race among these seeds has that mid-race event"));
    }
    let races = outcomes.len() as u64;
    let timed_out = outcomes.iter().filter(|outcome| outcome.timed_out).count();
    if timed_out > 0 {
        return Err(anyhow!(
            "{timed_out} of {races} races hit the tick limit before every duck finished"
        ));
    }
    let total = outcomes.len() as f64;

    let invalid = outcomes
        .iter()
        .filter(|outcome| {
            let mut seen = vec![false; players];
            outcome.order.len() != players
                || outcome
                    .order
                    .iter()
                    .any(|&slot| slot >= players || std::mem::replace(&mut seen[slot], true))
        })
        .count();
    if invalid > 0 {
        return Err(anyhow!("{invalid} results are not a full ranking"));
    }

    let mut wins = vec![0u64; players];
    let mut last = vec![0u64; players];
    let mut bottom_two = vec![0u64; players];
    let mut rank_sum = vec![0u64; players];
    let mut pairs: BTreeMap<(usize, usize), u64> = BTreeMap::new();
    for outcome in &outcomes {
        wins[outcome.order[0]] += 1;
        let (a, b) = (outcome.order[players - 1], outcome.order[players - 2]);
        last[a] += 1;
        bottom_two[a] += 1;
        bottom_two[b] += 1;
        *pairs.entry((a.min(b), a.max(b))).or_default() += 1;
        for (place, &slot) in outcome.order.iter().enumerate() {
            rank_sum[slot] += place as u64 + 1;
        }
    }

    let mut out = String::new();
    let p_two = 2.0 / players as f64;
    // 95 % half-width of one slot's bottom-two share.
    let half_width = 1.96 * (p_two * (1.0 - p_two) / total).sqrt() * 100.0;
    writeln!(
        out,
        "fairness {} {}: {races} races of {players} identical ducks, NORMAL card (the last two lose){}.\n",
        race_protocol::versions::RACE_BALANCE_VERSION,
        &race_core::ENGINE_BUILD_ID[..12],
        match (offset, mid) {
            (0, None) => String::new(),
            (_, None) => format!(", seeds from #{offset}"),
            (_, Some(kind)) => format!(
                ", only races with a mid-race {} among seeds #{offset}..#{end}",
                kind.as_str()
            ),
        },
    )?;
    writeln!(
        out,
        "Expected per slot: win {:.2} %, last {:.2} %, bottom two {:.2} % (95 % interval of one slot's bottom-two share: ± {half_width:.2} points).\n",
        100.0 / players as f64,
        100.0 / players as f64,
        p_two * 100.0,
    )?;
    writeln!(
        out,
        "| Slot | wins % | last % | bottom two % | mean final rank |"
    )?;
    writeln!(out, "|---|---|---|---|---|")?;
    for slot in 0..players {
        writeln!(
            out,
            "| {} | {:.2} | {:.2} | {:.2} | {:.3} |",
            slot + 1,
            100.0 * wins[slot] as f64 / total,
            100.0 * last[slot] as f64 / total,
            100.0 * bottom_two[slot] as f64 / total,
            rank_sum[slot] as f64 / total,
        )?;
    }
    let spread = |counts: &[u64]| {
        let shares = counts.iter().map(|&count| 100.0 * count as f64 / total);
        (
            shares.clone().fold(f64::MAX, f64::min),
            shares.fold(f64::MIN, f64::max),
        )
    };
    writeln!(
        out,
        "\n| Test against equal odds | range over slots | chi-square (df) | p |"
    )?;
    writeln!(out, "|---|---|---|---|")?;
    for (name, counts, marked) in [
        ("wins", &wins, 1usize),
        ("last place", &last, 1),
        ("bottom two", &bottom_two, 2),
    ] {
        let (low, high) = spread(counts);
        let (statistic, p) = uniformity(counts, marked);
        writeln!(
            out,
            "| {name} by slot | {low:.2}–{high:.2} % | {statistic:.2} ({}) | {p:.3} |",
            players - 1,
        )?;
    }
    let pair_cells = players * (players - 1) / 2;
    let pair_counts: Vec<u64> = (0..players)
        .flat_map(|a| ((a + 1)..players).map(move |b| (a, b)))
        .map(|pair| pairs.get(&pair).copied().unwrap_or(0))
        .collect();
    let (statistic, p) = uniformity(&pair_counts, 1);
    let expected_pair = total / pair_cells as f64;
    writeln!(
        out,
        "| which pair loses ({pair_cells} pairs, {expected_pair:.0} expected each) | {}–{} races | {statistic:.2} ({}) | {p:.3} |",
        pair_counts.iter().min().copied().unwrap_or(0),
        pair_counts.iter().max().copied().unwrap_or(0),
        pair_cells - 1,
    )?;

    // The same bottom-two test inside the races of each river event.
    for (name, pick) in [
        (
            "Mid-race event",
            (|outcome: &Outcome| outcome.mid) as fn(&Outcome) -> _,
        ),
        ("Final-stretch event", |outcome: &Outcome| outcome.late),
    ] {
        writeln!(
            out,
            "\n| {name} | races | bottom two by slot, range | chi-square ({}) | p |",
            players - 1
        )?;
        writeln!(out, "|---|---|---|---|---|")?;
        for kind in RiverEventKind::ALL {
            let mut counts = vec![0u64; players];
            let mut with = 0u64;
            for outcome in outcomes
                .iter()
                .filter(|outcome| pick(outcome) == Some(*kind))
            {
                with += 1;
                counts[outcome.order[players - 1]] += 1;
                counts[outcome.order[players - 2]] += 1;
            }
            if with == 0 {
                continue;
            }
            let shares = counts
                .iter()
                .map(|&count| 100.0 * count as f64 / with as f64);
            let (low, high) = (
                shares.clone().fold(f64::MAX, f64::min),
                shares.fold(f64::MIN, f64::max),
            );
            let (statistic, p) = uniformity(&counts, 2);
            writeln!(
                out,
                "| {} | {with} | {low:.2}–{high:.2} % | {statistic:.2} | {p:.3} |",
                kind.as_str(),
            )?;
        }
    }

    // Who the events single out: every slot should be picked equally often.
    let mut labels: Vec<&'static str> = outcomes
        .iter()
        .flat_map(|outcome| outcome.picks.iter().map(|(label, _)| *label))
        .collect();
    labels.sort_unstable();
    labels.dedup();
    if !labels.is_empty() {
        writeln!(
            out,
            "\n| Picked by an event | ducks | share by slot, range | chi-square ({}) | p |",
            players - 1
        )?;
        writeln!(out, "|---|---|---|---|---|")?;
    }
    for label in labels {
        let mut counts = vec![0u64; players];
        // Per race: `k` different ducks picked. Sums for the variance
        // correction of `uniformity_scaled`.
        let (mut picked_sum, mut spread_sum) = (0.0_f64, 0.0_f64);
        for outcome in &outcomes {
            let mut in_race = 0usize;
            for (_, slot) in outcome.picks.iter().filter(|(pick, _)| *pick == label) {
                counts[*slot] += 1;
                in_race += 1;
            }
            picked_sum += in_race as f64;
            spread_sum += (in_race * (players - in_race.min(players))) as f64;
        }
        let picked: u64 = counts.iter().sum();
        let shares = counts
            .iter()
            .map(|&count| 100.0 * count as f64 / picked as f64);
        let (low, high) = (
            shares.clone().fold(f64::MAX, f64::min),
            shares.fold(f64::MIN, f64::max),
        );
        if spread_sum == 0.0 {
            // Every race picked every duck: nothing to test.
            continue;
        }
        let (statistic, p) =
            uniformity_scaled(&counts, (players as f64 - 1.0) * picked_sum / spread_sum);
        writeln!(
            out,
            "| {label} | {picked} | {low:.2}–{high:.2} % | {statistic:.2} | {p:.3} |"
        )?;
    }

    let mut ticks: Vec<u32> = outcomes
        .iter()
        .map(|outcome| outcome.finish_ticks)
        .collect();
    ticks.sort_unstable();
    let seconds = |tick: u32| f64::from(tick) / f64::from(race_protocol::versions::RACE_TICK_RATE);
    writeln!(
        out,
        "\nRace length: median {:.1} s, shortest {:.1} s, longest {:.1} s. Races that hit the tick limit: {timed_out}. Results that are not a full ranking: {invalid}.",
        seconds(ticks[ticks.len() / 2]),
        seconds(ticks[0]),
        seconds(ticks[ticks.len() - 1]),
    )?;
    Ok(out)
}
