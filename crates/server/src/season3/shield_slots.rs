//! Shield slots ("suất Khiên"): who may use a Season Shield in this week's race.
//!
//! A `SeasonShieldChoice` row is a **request**. Requests cost nothing and can be withdrawn while
//! the week is open. At most [`SHIELD_SLOTS`] of them get a slot, and only a duck with a slot is
//! shielded and pays its Shield (`docs/2027/16-shield-mechanics.md`):
//!
//! - eligible: races this week (not skipped, not the ghost), holds a Shield, and is not resting;
//! - resting: used a Shield in the last official race it took part in this season. A week sat out
//!   does not end the rest; a denied request, a test, failed or voided race never starts one;
//! - order: fewest Shields used this season first, then a draw from the week's lock seed. Never
//!   the time of the request: being offline costs nothing.
//!
//! The slots are not stored between `lock` and the start: they are a function of the lock seed
//! and of rows nobody can change while the week is locked, so the player page and the start
//! compute the same answer. The start writes them to `RaceParticipant.usedShield`, and the
//! resolve step reads that. The lock seed never decides a race (every start draws its own seed)
//! and no API answer carries it.

use race_core::rng::create_race_rng;
use sqlx::SqliteConnection;

use super::is_ghost_duck;
use super::payload::skipped_contains;

/// Shields that can be in effect in one official race.
pub const SHIELD_SLOTS: usize = 2;

/// An eligible request.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ShieldRequest {
    pub season_player_id: i64,
    pub user_id: i64,
    /// `SeasonPlayer.shieldsUsed`: Shields spent this season.
    pub shields_used: i64,
}

/// The requests that get a slot, in priority order. The order of `requests` does not matter.
#[must_use]
pub fn allocate(lock_seed: &str, requests: &[ShieldRequest]) -> Vec<ShieldRequest> {
    let mut drawn = requests.to_vec();
    drawn.sort_by_key(|request| request.user_id);
    let mut rng = create_race_rng(lock_seed, "shield-slots");
    for index in (1..drawn.len()).rev() {
        let swap = rng.index(index + 1);
        drawn.swap(index, swap);
    }
    // Stable: equal use counts keep the drawn order.
    drawn.sort_by_key(|request| request.shields_used);
    drawn.truncate(SHIELD_SLOTS);
    drawn
}

/// User ids that used a Shield in the last official race they took part in before
/// `week_number` (module docs: resting).
///
/// A voided race is not pointed at by any week, so it does not count.
///
/// # Errors
/// A DB error.
pub async fn resting_user_ids(
    conn: &mut SqliteConnection,
    season_id: i64,
    week_number: i64,
) -> Result<Vec<i64>, sqlx::Error> {
    sqlx::query_scalar(
        r#"SELECT "userId" FROM (
             SELECT "RaceParticipant"."userId", "RaceParticipant"."usedShield",
                    ROW_NUMBER() OVER (PARTITION BY "RaceParticipant"."userId"
                                       ORDER BY "SeasonWeek"."weekNumber" DESC) AS "nth"
             FROM "SeasonWeek" JOIN "RaceParticipant" ON "RaceParticipant"."raceId" = "SeasonWeek"."raceId"
             WHERE "SeasonWeek"."seasonId" = ? AND "SeasonWeek"."status" = 'resolved'
               AND "SeasonWeek"."weekNumber" < ? AND "RaceParticipant"."cloneIndex" IS NULL)
           WHERE "nth" = 1 AND "usedShield" = 1 ORDER BY "userId""#,
    )
    .bind(season_id)
    .bind(week_number)
    .fetch_all(conn)
    .await
}

/// The week a slot draw is for.
#[derive(Clone, Copy, Debug)]
pub struct LockedWeek<'a> {
    pub id: i64,
    pub season_id: i64,
    pub week_number: i64,
    /// `SeasonWeek.raceSeed`, drawn by `lock`.
    pub lock_seed: &'a str,
    /// `parseSkippedPlayerIds(week.skippedPlayerIdsJson)`.
    pub skipped: &'a [f64],
}

/// The slots of a locked week.
///
/// # Errors
/// A DB error.
pub async fn week_slots(
    conn: &mut SqliteConnection,
    week: LockedWeek<'_>,
) -> Result<Vec<ShieldRequest>, sqlx::Error> {
    let resting = resting_user_ids(conn, week.season_id, week.week_number).await?;
    let rows: Vec<(i64, i64, i64, String)> = sqlx::query_as(
        r#"SELECT "SeasonPlayer"."id", "SeasonPlayer"."userId", "SeasonPlayer"."shieldsUsed", "User"."name"
           FROM "SeasonShieldChoice"
           JOIN "SeasonPlayer" ON "SeasonPlayer"."id" = "SeasonShieldChoice"."seasonPlayerId"
           JOIN "User" ON "User"."id" = "SeasonPlayer"."userId"
           WHERE "SeasonShieldChoice"."weekId" = ? AND "SeasonPlayer"."shields" > 0"#,
    )
    .bind(week.id)
    .fetch_all(conn)
    .await?;
    let eligible: Vec<ShieldRequest> = rows
        .into_iter()
        .filter(|(_, user_id, _, name)| {
            !is_ghost_duck(name)
                && !skipped_contains(week.skipped, *user_id)
                && !resting.contains(user_id)
        })
        .map(
            |(season_player_id, user_id, shields_used, _)| ShieldRequest {
                season_player_id,
                user_id,
                shields_used,
            },
        )
        .collect();
    Ok(allocate(week.lock_seed, &eligible))
}

/// What a player sees about their own Shield this week (`currentWeek.shieldState`). Nobody
/// else's state is ever served before the race runs.
#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ShieldState {
    /// Holds no Shield.
    None,
    /// Used one in the last race: cannot request one for this race.
    Resting,
    /// Holds a Shield and has not asked to use it.
    Available,
    /// Asked; slots are given out at `lock`.
    Requested,
    /// Has a slot in this week's race.
    Granted,
    /// Asked, but the slots went to others: the Shield is kept.
    Denied,
}

/// The state of one duck that races this week. `slots` is `None` while the week is open.
#[must_use]
pub fn shield_state(
    shields: i64,
    resting: bool,
    requested: bool,
    slots: Option<&[ShieldRequest]>,
    season_player_id: i64,
) -> ShieldState {
    match (requested, slots) {
        // First of all: a re-race can take back the Shield a request was made for, or start a
        // rest, and the player must still be able to withdraw it.
        (true, None) => ShieldState::Requested,
        _ if resting => ShieldState::Resting,
        _ if shields < 1 => ShieldState::None,
        (false, _) => ShieldState::Available,
        (true, Some(slots)) => {
            if slots
                .iter()
                .any(|slot| slot.season_player_id == season_player_id)
            {
                ShieldState::Granted
            } else {
                ShieldState::Denied
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn request(user_id: i64, shields_used: i64) -> ShieldRequest {
        ShieldRequest {
            season_player_id: user_id * 10,
            user_id,
            shields_used,
        }
    }

    fn users(slots: &[ShieldRequest]) -> Vec<i64> {
        let mut ids: Vec<i64> = slots.iter().map(|slot| slot.user_id).collect();
        ids.sort();
        ids
    }

    #[test]
    fn everybody_gets_a_slot_when_there_are_enough() {
        assert_eq!(allocate("seed", &[]), []);
        assert_eq!(users(&allocate("seed", &[request(4, 9)])), [4]);
        assert_eq!(
            users(&allocate("seed", &[request(4, 9), request(2, 0)])),
            [2, 4]
        );
    }

    #[test]
    fn fewest_uses_go_first_whatever_the_seed() {
        for seed in 0..200 {
            let slots = allocate(
                &format!("seed-{seed}"),
                &[request(1, 2), request(2, 0), request(3, 1), request(4, 0)],
            );
            assert_eq!(users(&slots), [2, 4], "seed {seed}");
        }
    }

    #[test]
    fn the_order_of_the_requests_does_not_matter() {
        let requests = [request(1, 0), request(2, 0), request(3, 0), request(4, 0)];
        let mut reversed = requests;
        reversed.reverse();
        for seed in 0..50 {
            let seed = format!("seed-{seed}");
            assert_eq!(allocate(&seed, &requests), allocate(&seed, &reversed));
        }
    }

    #[test]
    fn what_the_player_sees() {
        use ShieldState::{Available, Denied, Granted, None as NoShield, Requested, Resting};
        let slots = [request(1, 0)];
        let closed = Some(slots.as_slice());
        for (shields, resting, requested, slots, expected) in [
            (0, false, false, None, NoShield),
            (1, false, false, None, Available),
            (1, true, false, None, Resting),
            (1, false, true, None, Requested),
            // Still withdrawable after a re-race changed the balance or started a rest.
            (0, false, true, None, Requested),
            (1, true, true, None, Requested),
            (1, true, true, closed, Resting),
            (0, false, true, closed, NoShield),
            (1, false, false, closed, Available),
            (1, false, true, closed, Granted),
        ] {
            assert_eq!(
                shield_state(shields, resting, requested, slots, 10),
                expected
            );
        }
        assert_eq!(shield_state(1, false, true, closed, 20), Denied);
    }

    #[test]
    fn equal_requests_have_equal_odds() {
        let requests: Vec<ShieldRequest> = (1..=8).map(|user| request(user, 1)).collect();
        let mut wins = [0_u32; 8];
        let draws = 8000_u32;
        for seed in 0..draws {
            for slot in allocate(&format!("draw-{seed}"), &requests) {
                wins[usize::try_from(slot.user_id - 1).unwrap()] += 1;
            }
        }
        // 2 slots of 8: 2000 expected each, standard deviation about 39.
        for (index, count) in wins.iter().enumerate() {
            assert!((1800..=2200).contains(count), "user {}: {count}", index + 1);
        }
    }
}
