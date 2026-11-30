//! `rerace-week` ("Đua lại", admin only): voids a resolved official race and puts its week back
//! to `locked` with a fresh race seed, so the host can run the week's race again.
//!
//! Everything the resolve step (T2, `live/resolve.rs`) gave out is taken back in the same
//! `BEGIN IMMEDIATE` transaction as the admin action:
//!
//! - each official duck's Season row: Scars and Shields (the exact inverse of
//!   [`apply_scar_economy`], from the race's stored `gotScar`/`usedShield`), `shieldsUsed`,
//!   `predictionPoints`, `raceCount`, `raceWins`, `championshipPoints`;
//! - the King: the crown before the race (a streak ≥ 2 after it means the same King one streak
//!   lower; a streak of 1 replays the King chain of the season's earlier resolved weeks, checked
//!   against the current crown);
//! - the week's `SeasonPrediction.pointsAwarded` (back to 0);
//! - the race's QP: one `RACE_VOIDED` ledger row per grant, taking back at most the balance the
//!   duck still has (the shortfall is logged and answered, never a negative balance);
//! - the week: `locked`, `raceId`/`recap`/`resolvedAt` cleared, a new seed (the old one appended
//!   to `previousRaceSeeds`, as `reseed-week`), auto loadouts re-rolled from it.
//!
//! The voided race keeps its replay, events and participants (it stays viewable by URL) but no
//! week points at it any more, so history, the dashboard and balance telemetry skip it. It gets a
//! `RACE_VOIDED` meta event and a verdict prefixed with [`VOIDED_VERDICT_PREFIX`].
//!
//! Refused when the week is not the latest one with season effects (a later week resolved,
//! racing or locked), when another week is racing, or when the stored state no longer matches
//! what the race wrote (an admin edit since): nothing is written then.

use std::collections::BTreeMap;

use axum::http::StatusCode;
use race_protocol::config::ResolvedRaceConfig;
use serde::Serialize;
use serde_json::{Value, json};
use sqlx::SqliteConnection;

use super::actions::{
    ActionResult, active_players, bad_request, fail, internal, lookup_id, ok_json,
    write_auto_loadouts,
};
use super::rows::{ActiveSeason, loadouts_for_week, week_by_id};
use super::seed::{create_race_seed, seed_commit};
use crate::cosmetics::ids::cuid;
use crate::cosmetics::js::{property, stringify, truthy};
use crate::db::DbTime;
use crate::season3::is_ghost_duck;
use crate::season3::payload::parse_skipped_player_ids;
#[cfg(doc)]
use crate::season3::resolve::apply_scar_economy;

/// Prepended to a voided race's `finalVerdict`.
pub const VOIDED_VERDICT_PREFIX: &str = "🔁 ĐÃ ĐUA LẠI — kết quả bị huỷ. ";
/// The meta event a voided race gets.
pub const RACE_VOIDED_EVENT: &str = "RACE_VOIDED";
/// The ledger reason of a QP take-back.
pub const RACE_VOIDED_REASON: &str = "RACE_VOIDED";

/// `(scars, shields)` before a race, from the values after it and what the race did:
/// the inverse of `apply_scar_economy(before, got_scar as points, used_shield)`.
///
/// Season rows always hold fewer than two Scars between races (two become a Shield), so the
/// inverse is unique. `None` when the stored values cannot come from that race (edited since).
#[must_use]
pub fn undo_scar_economy(
    scars_after: i64,
    shields_after: i64,
    got_scar: bool,
    used_shield: bool,
) -> Option<(i64, i64)> {
    if !(0..2).contains(&scars_after) {
        return None;
    }
    // `apply_scar_economy` adds the Scar point only when no Shield was consumed.
    let scarred = got_scar && !used_shield;
    let (scars_before, converted) = match (scarred, scars_after) {
        (false, scars) => (scars, 0),
        // 1 + 1 Scar became a Shield.
        (true, 0) => (1, 1),
        (true, _) => (0, 0),
    };
    let shields_before = shields_after - converted + i64::from(used_shield);
    // A used Shield was there to use (`shieldConfirmed && shields > 0`).
    if shields_after - converted < 0 || (used_shield && shields_before < 1) {
        return None;
    }
    Some((scars_before, shields_before))
}

/// One resolved official race of the season, for the King chain.
#[derive(Clone, Debug)]
pub struct KingRace {
    /// Every user in the race (ghosts included): a King who sat the race out loses the crown.
    pub entrants: Vec<i64>,
    /// `(userId, official rank)` of the non-ghost ducks.
    pub ranking: Vec<(i64, i64)>,
}

/// `(userId, streak)` of the King after `race`, from the King before it: the
/// `resolveSeason3Race` rule (a King who races and stays Top 3 keeps the crown, streak + 1;
/// otherwise the winner takes it with streak 1).
#[must_use]
pub fn next_king(previous: Option<(i64, i64)>, race: &KingRace) -> Option<(i64, i64)> {
    let winner = race
        .ranking
        .iter()
        .min_by_key(|(_, rank)| *rank)
        .map(|(user, _)| *user)?;
    let previous = previous.filter(|(user, _)| race.entrants.contains(user));
    let keeps = previous.is_some_and(|(user, _)| {
        race.ranking
            .iter()
            .any(|(ranked, rank)| *ranked == user && *rank <= 3)
    });
    match previous {
        Some((user, streak)) if keeps => Some((user, streak + 1)),
        _ => Some((winner, 1)),
    }
}

#[derive(sqlx::FromRow)]
struct RaceRow {
    #[sqlx(rename = "isTest")]
    is_test: bool,
    #[sqlx(rename = "engineState")]
    engine_state: String,
    #[sqlx(rename = "finalVerdict")]
    final_verdict: Option<String>,
    #[sqlx(rename = "engineConfigJson")]
    engine_config_json: Option<String>,
}

#[derive(sqlx::FromRow)]
struct ParticipantRow {
    #[sqlx(rename = "userId")]
    user_id: i64,
    #[sqlx(rename = "initialRank")]
    initial_rank: Option<i64>,
    #[sqlx(rename = "gotScar")]
    got_scar: bool,
    #[sqlx(rename = "usedShield")]
    used_shield: bool,
}

#[derive(sqlx::FromRow)]
struct QuackRow {
    id: String,
    #[sqlx(rename = "seasonPlayerId")]
    season_player_id: i64,
    amount: i64,
    reason: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct QpShortfall {
    season_player_id: i64,
    amount: i64,
    taken: i64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Reraced {
    ok: bool,
    week_id: i64,
    voided_race_id: i64,
    /// `sha256(raceSeed)` of the new seed (D17: never the seed).
    seed_commit: String,
    restored_players: usize,
    /// QP a duck had already spent and so could not be taken back.
    qp_shortfalls: Vec<QpShortfall>,
}

fn conflict(message: impl Into<std::borrow::Cow<'static, str>>) -> super::actions::ActionError {
    fail(StatusCode::CONFLICT, message)
}

/// The official (non-ghost) user ids of a race, from its stored config.
fn official_ids(config_json: Option<&str>) -> Result<Vec<i64>, super::actions::ActionError> {
    let config: ResolvedRaceConfig = config_json
        .ok_or_else(|| conflict("Race thiếu engine config: không đua lại được"))
        .and_then(|text| {
            serde_json::from_str(text).map_err(|error| internal(format!("engine config: {error}")))
        })?;
    config
        .players
        .iter()
        .filter(|player| !player.is_ghost)
        .map(|player| {
            player
                .player_id
                .as_str()
                .parse::<i64>()
                .map_err(|_| internal(format!("config player id {}", player.player_id)))
        })
        .collect()
}

/// The King chain input of a resolved race: entrants and the official ranking (ghosts by name,
/// as the TS meta layer decided them).
async fn king_race(conn: &mut SqliteConnection, race_id: i64) -> Result<KingRace, sqlx::Error> {
    let rows: Vec<(i64, Option<i64>, String)> = sqlx::query_as(
        r#"SELECT "RaceParticipant"."userId", "RaceParticipant"."initialRank", "User"."name"
           FROM "RaceParticipant" JOIN "User" ON "User"."id" = "RaceParticipant"."userId"
           WHERE "RaceParticipant"."raceId" = ? AND "RaceParticipant"."cloneIndex" IS NULL"#,
    )
    .bind(race_id)
    .fetch_all(&mut *conn)
    .await?;
    Ok(KingRace {
        entrants: rows.iter().map(|(user, _, _)| *user).collect(),
        ranking: rows
            .iter()
            .filter(|(_, _, name)| !is_ghost_duck(name))
            .filter_map(|(user, rank, _)| Some((*user, (*rank)?)))
            .collect(),
    })
}

/// Runs `rerace-week` (module docs).
#[allow(clippy::too_many_lines)]
pub async fn rerace_week(
    conn: &mut SqliteConnection,
    body: &Value,
    season: &ActiveSeason,
) -> ActionResult {
    let week_value = property(body, "weekId");
    if !truthy(week_value) {
        return Err(bad_request("weekId là bắt buộc"));
    }
    let Some(week) = week_by_id(conn, lookup_id(week_value)?).await? else {
        return Err(fail(StatusCode::NOT_FOUND, "Tuần không tồn tại"));
    };
    if week.season_id != season.season.id {
        return Err(conflict("Tuần không thuộc Season active"));
    }
    let (Some(race_id), "resolved") = (week.race_id, week.status.as_str()) else {
        return Err(conflict("Chỉ đua lại được tuần đã có kết quả (resolved)"));
    };
    if let Some(other) = season.weeks.iter().find(|other| {
        other.id != week.id
            && (other.status == "racing"
                || (other.week_number > week.week_number
                    && matches!(other.status.as_str(), "locked" | "resolved")))
    }) {
        return Err(conflict(format!(
            "Tuần {} đang {}: chỉ đua lại được tuần mới nhất",
            other.week_number, other.status
        )));
    }

    let race: RaceRow = sqlx::query_as(
        r#"SELECT "isTest", "engineState", "finalVerdict", "engineConfigJson" FROM "Race" WHERE "id" = ?"#,
    )
    .bind(race_id)
    .fetch_optional(&mut *conn)
    .await?
    .ok_or_else(|| internal(format!("week {} points at missing race {race_id}", week.id)))?;
    if race.is_test || race.engine_state != "RESOLVED" {
        return Err(conflict(format!(
            "Race #{race_id} không phải race chính thức đã resolve"
        )));
    }
    let official = official_ids(race.engine_config_json.as_deref())?;

    let participants: Vec<ParticipantRow> = sqlx::query_as(
        r#"SELECT "userId", "initialRank", "gotScar", "usedShield" FROM "RaceParticipant"
           WHERE "raceId" = ? AND "cloneIndex" IS NULL"#,
    )
    .bind(race_id)
    .fetch_all(&mut *conn)
    .await?;
    let ranked: Vec<&ParticipantRow> = participants
        .iter()
        .filter(|row| official.contains(&row.user_id) && row.initial_rank.is_some())
        .collect();
    if ranked.len() != official.len() {
        return Err(internal(format!(
            "race {race_id}: {} official ducks but {} ranked participants",
            official.len(),
            ranked.len()
        )));
    }
    let field_size = i64::try_from(ranked.len()).map_err(internal)?;

    // Prediction points the race awarded, per predicting Season player.
    let predictions: Vec<(i64, i64)> = sqlx::query_as(
        r#"SELECT "predictorPlayerId", "pointsAwarded" FROM "SeasonPrediction" WHERE "weekId" = ?"#,
    )
    .bind(week.id)
    .fetch_all(&mut *conn)
    .await?;
    let mut prediction_points: BTreeMap<i64, i64> = BTreeMap::new();
    for (player_id, points) in &predictions {
        *prediction_points.entry(*player_id).or_default() += points;
    }

    // The King before the race.
    let king_now: Vec<(i64, i64)> = season
        .players
        .iter()
        .filter(|entry| entry.player.is_king)
        .map(|entry| (entry.player.user_id, entry.player.king_streak))
        .collect();
    let [(king_user, king_streak)] = king_now[..] else {
        return Err(conflict(format!(
            "Season đang có {} King (cần đúng 1 sau race): không đua lại được",
            king_now.len()
        )));
    };
    let king_before = if king_streak >= 2 {
        Some((king_user, king_streak - 1))
    } else {
        let mut earlier: Vec<_> = season
            .weeks
            .iter()
            .filter(|other| other.status == "resolved" && other.week_number < week.week_number)
            .filter_map(|other| Some((other.week_number, other.race_id?)))
            .collect();
        earlier.sort();
        let mut king = None;
        for (_, earlier_race) in earlier {
            king = next_king(king, &king_race(conn, earlier_race).await?);
        }
        let this_race = king_race(conn, race_id).await?;
        if next_king(king, &this_race) != Some((king_user, king_streak)) {
            return Err(conflict(
                "Không dựng lại được King trước race (lịch sử King không khớp): không đua lại được",
            ));
        }
        king
    };

    // Season rows before the race.
    let mut restores = Vec::with_capacity(ranked.len());
    for row in &ranked {
        let entry = season
            .players
            .iter()
            .find(|entry| entry.player.user_id == row.user_id)
            .ok_or_else(|| conflict(format!("User {} không còn trong Season", row.user_id)))?;
        let player = &entry.player;
        let rank = row.initial_rank.unwrap_or_default();
        let (scars, shields) =
            undo_scar_economy(player.scars, player.shields, row.got_scar, row.used_shield)
                .ok_or_else(|| {
                    conflict(format!(
                        "Sẹo/Khiên của {} đã đổi sau race: không đua lại được",
                        entry.user.name
                    ))
                })?;
        let race_points = field_size - rank + 1;
        let points = prediction_points
            .get(&player.id)
            .copied()
            .unwrap_or_default();
        let won = i64::from(rank == 1);
        let used = i64::from(row.used_shield);
        if player.race_count < 1
            || player.race_wins < won
            || player.championship_points < race_points
            || player.prediction_points < points
            || player.shields_used < used
        {
            return Err(conflict(format!(
                "Chỉ số Season của {} không khớp race: không đua lại được",
                entry.user.name
            )));
        }
        restores.push((player.id, scars, shields, used, points, won, race_points));
    }
    // A predictor who did not race still got points.
    for (player_id, points) in &prediction_points {
        if *points != 0 && !restores.iter().any(|restore| restore.0 == *player_id) {
            restores.push((*player_id, -1, -1, 0, *points, 0, 0));
        }
    }

    let now = DbTime::now();
    for (player_id, scars, shields, used, points, won, race_points) in &restores {
        let racer = *scars >= 0;
        sqlx::query(
            r#"UPDATE "SeasonPlayer" SET
                 "scars" = CASE WHEN ? THEN ? ELSE "scars" END,
                 "shields" = CASE WHEN ? THEN ? ELSE "shields" END,
                 "shieldsUsed" = "shieldsUsed" - ?, "predictionPoints" = "predictionPoints" - ?,
                 "raceCount" = "raceCount" - ?, "raceWins" = "raceWins" - ?,
                 "championshipPoints" = "championshipPoints" - ?,
                 "isKing" = 0, "kingStreak" = 0, "updatedAt" = ?
               WHERE "id" = ?"#,
        )
        .bind(racer)
        .bind(scars)
        .bind(racer)
        .bind(shields)
        .bind(used)
        .bind(points)
        .bind(i64::from(racer))
        .bind(won)
        .bind(race_points)
        .bind(now)
        .bind(player_id)
        .execute(&mut *conn)
        .await?;
    }
    sqlx::query(
        r#"UPDATE "SeasonPlayer" SET "isKing" = 0, "kingStreak" = 0, "updatedAt" = ?
           WHERE "seasonId" = ? AND "isKing" = 1"#,
    )
    .bind(now)
    .bind(season.season.id)
    .execute(&mut *conn)
    .await?;
    if let Some((user, streak)) = king_before {
        sqlx::query(
            r#"UPDATE "SeasonPlayer" SET "isKing" = 1, "kingStreak" = ?, "updatedAt" = ?
               WHERE "seasonId" = ? AND "userId" = ?"#,
        )
        .bind(streak)
        .bind(now)
        .bind(season.season.id)
        .bind(user)
        .execute(&mut *conn)
        .await?;
    }
    sqlx::query(r#"UPDATE "SeasonPrediction" SET "pointsAwarded" = 0 WHERE "weekId" = ?"#)
        .bind(week.id)
        .execute(&mut *conn)
        .await?;

    // QP: one take-back row per grant of this race.
    let grants: Vec<QuackRow> = sqlx::query_as(
        r#"SELECT "id", "seasonPlayerId", "amount", "reason" FROM "CurrencyTransaction"
           WHERE "raceId" = ? AND "amount" > 0 ORDER BY "createdAt", "id""#,
    )
    .bind(race_id)
    .fetch_all(&mut *conn)
    .await?;
    let mut qp_shortfalls = Vec::new();
    for grant in grants
        .iter()
        .filter(|grant| grant.reason != RACE_VOIDED_REASON)
    {
        let balance: i64 =
            sqlx::query_scalar(r#"SELECT "quackPoints" FROM "SeasonPlayer" WHERE "id" = ?"#)
                .bind(grant.season_player_id)
                .fetch_one(&mut *conn)
                .await?;
        let taken = grant.amount.min(balance.max(0));
        if taken < grant.amount {
            qp_shortfalls.push(QpShortfall {
                season_player_id: grant.season_player_id,
                amount: grant.amount,
                taken,
            });
        }
        if taken == 0 {
            continue;
        }
        sqlx::query(
            r#"UPDATE "SeasonPlayer" SET "quackPoints" = "quackPoints" - ?, "updatedAt" = ? WHERE "id" = ?"#,
        )
        .bind(taken)
        .bind(now)
        .bind(grant.season_player_id)
        .execute(&mut *conn)
        .await?;
        sqlx::query(
            r#"INSERT INTO "CurrencyTransaction" ("id", "seasonPlayerId", "amount", "reason", "raceId",
                   "cosmeticId", "gachaPullId", "idempotencyKey", "balanceAfter", "metadataJson", "createdAt")
               VALUES (?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?)"#,
        )
        .bind(cuid())
        .bind(grant.season_player_id)
        .bind(-taken)
        .bind(RACE_VOIDED_REASON)
        .bind(race_id)
        .bind(format!("race:{race_id}:void:{}", grant.id))
        .bind(balance - taken)
        .bind(stringify(&json!({
            "voidedTransactionId": grant.id,
            "voidedReason": grant.reason,
            "weekId": week.id,
            "weekNumber": week.week_number,
        })))
        .bind(now)
        .execute(&mut *conn)
        .await?;
    }

    // The voided race: kept for its URL, marked.
    let verdict = format!(
        "{VOIDED_VERDICT_PREFIX}{}",
        race.final_verdict.as_deref().unwrap_or_default()
    );
    sqlx::query(r#"UPDATE "Race" SET "finalVerdict" = ? WHERE "id" = ?"#)
        .bind(&verdict)
        .bind(race_id)
        .execute(&mut *conn)
        .await?;
    let (tick, timestamp): (i64, f64) = sqlx::query_as(
        r#"SELECT COALESCE(MAX("tick"), 0), COALESCE(MAX("timestampWithinRaceMs"), 0)
           FROM "RaceEngineEvent" WHERE "raceId" = ?"#,
    )
    .bind(race_id)
    .fetch_one(&mut *conn)
    .await?;
    sqlx::query(
        r#"INSERT INTO "RaceEngineEvent" ("raceId", "type", "tick", "timestampWithinRaceMs",
             "sourcePlayerId", "targetPlayerId", "metadataJson", "createdAt")
           VALUES (?, ?, ?, ?, NULL, NULL, ?, ?)"#,
    )
    .bind(race_id)
    .bind(RACE_VOIDED_EVENT)
    .bind(tick)
    .bind(timestamp)
    .bind(stringify(&json!({
        "weekId": week.id,
        "weekNumber": week.week_number,
    })))
    .bind(now)
    .execute(&mut *conn)
    .await?;

    // The week: locked again on a new seed (as `reseed-week`).
    let mut previous: Vec<String> = match week.previous_race_seeds.as_deref() {
        None | Some("") => Vec::new(),
        Some(text) => serde_json::from_str(text).map_err(|error| {
            internal(format!(
                "SeasonWeek.previousRaceSeeds is not a JSON string array: {error}"
            ))
        })?,
    };
    if let Some(old_seed) = &week.race_seed {
        previous.push(old_seed.clone());
    }
    let new_seed = create_race_seed();
    let skipped = parse_skipped_player_ids(week.skipped_player_ids_json.as_deref());
    let active = active_players(season, &skipped);
    let existing = loadouts_for_week(conn, week.id).await?;
    write_auto_loadouts(conn, week.id, &active, &existing, &new_seed).await?;
    sqlx::query(
        r#"UPDATE "SeasonWeek" SET "status" = 'locked', "raceId" = NULL, "recap" = NULL,
             "resolvedAt" = NULL, "raceSeed" = ?, "previousRaceSeeds" = ?, "updatedAt" = ?
           WHERE "id" = ?"#,
    )
    .bind(&new_seed)
    .bind(serde_json::to_string(&previous).map_err(internal)?)
    .bind(now)
    .bind(week.id)
    .execute(&mut *conn)
    .await?;

    tracing::warn!(
        target: "audit",
        action = "rerace-week",
        week_id = week.id,
        week_number = week.week_number,
        voided_race_id = race_id,
        restored_players = restores.len(),
        king_before = ?king_before,
        qp_shortfalls = qp_shortfalls.len(),
        old_seed_commit = %week.race_seed.as_deref().map(seed_commit).unwrap_or_default(),
        new_seed_commit = %seed_commit(&new_seed),
        "Season 3 race voided; week re-locked for a re-race"
    );
    Ok(ok_json(&Reraced {
        ok: true,
        week_id: week.id,
        voided_race_id: race_id,
        seed_commit: seed_commit(&new_seed),
        restored_players: restores.len(),
        qp_shortfalls,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::season3::resolve::apply_scar_economy;

    #[test]
    fn undo_inverts_the_scar_economy() {
        for scars in 0..2 {
            for shields in 0..4 {
                for got_scar in [false, true] {
                    for used in [false, true] {
                        if used && shields == 0 {
                            continue;
                        }
                        let after = apply_scar_economy(scars, shields, i64::from(got_scar), used);
                        assert_eq!(
                            undo_scar_economy(after.scars, after.shields, got_scar, used),
                            Some((scars, shields)),
                            "{scars} {shields} {got_scar} {used}"
                        );
                    }
                }
            }
        }
    }

    #[test]
    fn undo_refuses_states_the_race_cannot_have_written() {
        assert_eq!(undo_scar_economy(2, 0, false, false), None);
        assert_eq!(undo_scar_economy(0, 0, true, false), None);
    }

    #[test]
    fn king_chain_follows_the_crown_rule() {
        let race = |entrants: &[i64], ranking: &[(i64, i64)]| KingRace {
            entrants: entrants.to_vec(),
            ranking: ranking.to_vec(),
        };
        let first = race(&[1, 2, 3, 4], &[(2, 1), (1, 2), (3, 3), (4, 4)]);
        assert_eq!(next_king(None, &first), Some((2, 1)));
        // King 2 finishes 3rd: keeps the crown.
        let second = race(&[1, 2, 3, 4], &[(1, 1), (3, 2), (2, 3), (4, 4)]);
        assert_eq!(next_king(Some((2, 1)), &second), Some((2, 2)));
        // King 2 finishes 4th: the winner takes it.
        let third = race(&[1, 2, 3, 4], &[(1, 1), (3, 2), (4, 3), (2, 4)]);
        assert_eq!(next_king(Some((2, 2)), &third), Some((1, 1)));
        // King 2 sits out: the winner takes it.
        let absent = race(&[1, 3, 4], &[(4, 1), (1, 2), (3, 3)]);
        assert_eq!(next_king(Some((2, 2)), &absent), Some((4, 1)));
    }
}
