//! `/api/admin/season3` end to end on a baseline-schema DB (every action, auth, the ops report
//! and the new `reseed-week`), plus a run on a dev.db copy when `AUTODUCK_TEST_DEV_DB` is set.
//! Byte-for-byte parity with the TS route is checked by the admin Season 3 diff (TS handler vs
//! `autoduck serve` with `test-rng`, see `docs/rewrite/phase3-notes.md`).

// Server code, not the engine: the D4(b) type bans do not apply (see src/lib.rs).
#![allow(clippy::disallowed_types)]

mod common;

use std::path::Path;

use autoduck_server::db::{Db, DbTime};
use autoduck_server::http::{self, AppState};
use autoduck_server::season3::loadout::{auto_loadout_json, parse_item_ids};
use axum::body::Body;
use axum::http::{Method, Request, StatusCode};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use tower::ServiceExt;

const SECRET: &str = "admin-season3-test-secret-0123456789";
const PATH: &str = "/api/admin/season3";

struct Fixture {
    _dir: tempfile::TempDir,
    app: axum::Router,
    db: Db,
}

/// Baseline DB with four users (one is the ghost duck) and no season.
async fn fixture() -> Fixture {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("autoduck.db");
    let mut conn = common::create_db(&path).await;
    common::mark_all_migrations(&mut conn).await;
    let now = DbTime::now();
    for (id, name) in [
        (1, "Zịt An"),
        (2, "Zịt Bình"),
        (3, "Zịt Cường"),
        (4, "Thomas"),
    ] {
        sqlx::query(
            r#"INSERT INTO "User" ("id", "name", "createdAt", "updatedAt") VALUES (?, ?, ?, ?)"#,
        )
        .bind(id)
        .bind(name)
        .bind(now)
        .bind(now)
        .execute(&mut conn)
        .await
        .unwrap();
    }
    drop(conn);
    open(dir, &path).await
}

async fn open(dir: tempfile::TempDir, path: &Path) -> Fixture {
    let db = Db::open(path).await.unwrap();
    let config = common::config(dir.path(), path, &[("RACE_SECRET_KEY", SECRET)]);
    let state = AppState::new(config, db.clone());
    Fixture {
        app: http::router(state),
        db,
        _dir: dir,
    }
}

async fn send(f: &Fixture, request: Request<Body>) -> (StatusCode, Value) {
    let response = f.app.clone().oneshot(request).await.unwrap();
    let status = response.status();
    let bytes = response.into_body().collect().await.unwrap().to_bytes();
    (
        status,
        serde_json::from_slice(&bytes).unwrap_or(Value::Null),
    )
}

async fn get(f: &Fixture, uri: &str) -> (StatusCode, Value) {
    let request = Request::builder()
        .method(Method::GET)
        .uri(uri)
        .header("x-race-secret", SECRET)
        .body(Body::empty())
        .unwrap();
    send(f, request).await
}

async fn post_raw(f: &Fixture, body: &str, secret: Option<&str>) -> (StatusCode, Value) {
    let mut request = Request::builder()
        .method(Method::POST)
        .uri(PATH)
        .header("content-type", "application/json");
    if let Some(secret) = secret {
        request = request.header("x-race-secret", secret);
    }
    send(f, request.body(Body::from(body.to_owned())).unwrap()).await
}

async fn post(f: &Fixture, body: Value) -> (StatusCode, Value) {
    post_raw(f, &body.to_string(), Some(SECRET)).await
}

async fn scalar<T>(f: &Fixture, sql: &str) -> T
where
    T: for<'r> sqlx::Decode<'r, sqlx::Sqlite> + sqlx::Type<sqlx::Sqlite> + Send + Unpin,
{
    sqlx::query_scalar::<_, T>(sqlx::AssertSqlSafe(sql.to_owned()))
        .fetch_one(&f.db.reader)
        .await
        .unwrap()
}

async fn exec(f: &Fixture, sql: &str) {
    sqlx::raw_sql(sqlx::AssertSqlSafe(sql.to_owned()))
        .execute(&f.db.writer)
        .await
        .unwrap();
}

fn error(message: &str) -> Value {
    json!({ "error": message })
}

#[tokio::test]
async fn auth_and_body_parsing() {
    let f = fixture().await;
    let request = Request::builder().uri(PATH).body(Body::empty()).unwrap();
    assert_eq!(
        send(&f, request).await,
        (StatusCode::UNAUTHORIZED, error("Unauthorized"))
    );
    let query = format!("{PATH}?secret={SECRET}");
    let request = Request::builder().uri(&query).body(Body::empty()).unwrap();
    assert_eq!(
        send(&f, request).await,
        (StatusCode::OK, json!({ "season": null }))
    );
    // The body is parsed before the secret is checked.
    assert_eq!(
        post_raw(&f, "{bad", None).await,
        (StatusCode::BAD_REQUEST, error("Invalid JSON"))
    );
    assert_eq!(
        post_raw(&f, "{}", None).await,
        (StatusCode::UNAUTHORIZED, error("Unauthorized"))
    );
    assert_eq!(
        post_raw(&f, r#"{"secret":123}"#, None).await,
        (StatusCode::UNAUTHORIZED, error("Unauthorized"))
    );
    let body = json!({ "secret": format!(" {SECRET} "), "action": "lock" }).to_string();
    assert_eq!(
        post_raw(&f, &body, None).await,
        (StatusCode::NOT_FOUND, error("Chưa có Season active"))
    );
    // `body.action` on null throws inside the try block.
    assert_eq!(
        post_raw(&f, "null", Some(SECRET)).await,
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            error("Season 3 action failed")
        )
    );
}

#[tokio::test]
async fn season_lifecycle() {
    let f = fixture().await;
    assert_eq!(
        post(&f, json!({ "action": "create-season", "userIds": [1] })).await,
        (
            StatusCode::BAD_REQUEST,
            error("Season cần ít nhất 2 players")
        )
    );
    assert_eq!(
        post(&f, json!({ "action": "create-season", "userIds": "ab" }))
            .await
            .0,
        StatusCode::INTERNAL_SERVER_ERROR
    );
    let (status, created) = post(&f, json!({ "action": "create-season", "weeks": "3" })).await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(created["ok"], true);
    let week_id = created["weekId"].as_i64().unwrap();
    // Players come back in (seasonId, userId) index order; names joined by userId.
    let names: Vec<&str> = created["players"]
        .as_array()
        .unwrap()
        .iter()
        .map(|player| player["name"].as_str().unwrap())
        .collect();
    assert_eq!(names, ["Zịt An", "Zịt Bình", "Zịt Cường", "Thomas"]);
    assert_eq!(
        scalar::<i64>(&f, r#"SELECT "weeks" FROM "Season""#).await,
        3
    );
    assert_eq!(
        scalar::<i64>(&f, r#"SELECT COUNT(*) FROM "SeasonReward""#).await,
        5
    );
    assert!(scalar::<i64>(&f, r#"SELECT COUNT(*) FROM "PlayerAppearance""#).await == 4);
    assert_eq!(
        post(&f, json!({ "action": "create-season", "key": "S9" })).await,
        (StatusCode::CONFLICT, error("Đã có Season active"))
    );

    let (status, dashboard) = get(&f, PATH).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(dashboard["season"]["key"], "S3");
    // Players by name: "Thomas" sorts before "Zịt …".
    assert_eq!(dashboard["players"][0]["name"], "Thomas");
    assert!(
        dashboard["players"][0]["personalLink"]
            .as_str()
            .unwrap()
            .starts_with("/season-3?token=")
    );
    assert_eq!(
        dashboard["weeks"][0]["missingLoadoutUserIds"],
        json!([4, 1, 2, 3])
    );
    assert_eq!(dashboard["rewards"][0]["key"], "sticker");
    assert_eq!(
        dashboard["balance"],
        json!({ "items": [], "loadouts": [], "pickups": [] })
    );

    // toggle-skip
    assert_eq!(
        post(
            &f,
            json!({ "action": "toggle-skip", "weekId": week_id, "userId": 99 })
        )
        .await,
        (StatusCode::BAD_REQUEST, error("Dzịt không thuộc Season"))
    );
    let (status, toggled) = post(
        &f,
        json!({ "action": "toggle-skip", "weekId": week_id, "userId": 3 }),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(toggled["skippedPlayerIds"], json!([3]));
    let (_, toggled) = post(
        &f,
        json!({ "action": "toggle-skip", "weekId": week_id, "userId": 2 }),
    )
    .await;
    assert_eq!(toggled["skippedPlayerIds"], json!([3, 2]));
    // Only the ghost would be left besides user 1… then nobody but the ghost: refused.
    assert_eq!(
        post(
            &f,
            json!({ "action": "toggle-skip", "weekId": week_id, "userId": 1 })
        )
        .await,
        (StatusCode::BAD_REQUEST, error("Race cần 2–16 dzịt active"))
    );
    let stored: String = scalar(&f, r#"SELECT "skippedPlayerIdsJson" FROM "SeasonWeek""#).await;
    assert_eq!(stored, "[2,3]");
    let (_, toggled) = post(
        &f,
        json!({ "action": "toggle-skip", "weekId": week_id, "userId": 2 }),
    )
    .await;
    assert_eq!(toggled["skippedPlayerIds"], json!([3]));

    // set-chaos
    let (status, set) = post(
        &f,
        json!({ "action": "set-chaos", "weekId": week_id, "chaosType": "BOUNTY_HUNT", "targetUserId": 2 }),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(set["week"]["chaosTargetUserId"], 2);
    assert_eq!(
        post(
            &f,
            json!({ "action": "set-chaos", "weekId": week_id, "chaosType": "BOUNTY_HUNT", "targetUserId": 3 })
        )
        .await,
        (
            StatusCode::BAD_REQUEST,
            error("Mục tiêu Truy nã phải là một tuyển thủ đang tham gia tuần này")
        )
    );
    let (_, manual) = post(
        &f,
        json!({ "action": "set-chaos", "weekId": week_id, "chaosType": "DUO", "groups": [[1, 2], "x"] }),
    )
    .await;
    assert_eq!(manual["week"]["chaosPayload"], r#"[[1,2],"x"]"#);
    // The dashboard only shows groups that are an array of arrays.
    let (_, dashboard) = get(&f, PATH).await;
    assert!(dashboard["weeks"][0].get("chaosGroups").is_none());
    assert_eq!(
        post(
            &f,
            json!({ "action": "set-chaos", "weekId": week_id, "chaosType": "duo" })
        )
        .await,
        (StatusCode::BAD_REQUEST, error("Lá bài Chaos không hợp lệ"))
    );

    // lock writes auto loadouts for the active players only, from the race seed.
    let (status, locked) = post(&f, json!({ "action": "lock" })).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(locked["week"]["status"], "locked");
    // The answer never carries the seed (D17): read it from the DB.
    common::assert_no_seed_keys("lock", &locked);
    let seed = week_seed(&f, week_id).await.unwrap();
    assert_eq!(seed.len(), 64);
    assert_eq!(
        scalar::<i64>(
            &f,
            r#"SELECT COUNT(*) FROM "SeasonLoadout" WHERE "status" = 'auto'"#
        )
        .await,
        3
    );
    let items: String = scalar(
        &f,
        r#"SELECT "itemIdsJson" FROM "SeasonLoadout" WHERE "userId" = 1"#,
    )
    .await;
    assert_eq!(items, auto_loadout_json(&seed, 1));
    assert_eq!(
        post(&f, json!({ "action": "lock" })).await,
        (StatusCode::CONFLICT, error("Tuần không ở trạng thái open"))
    );
    assert_eq!(
        post(&f, json!({ "action": "start-race" })).await,
        (StatusCode::BAD_REQUEST, error("weekId là bắt buộc"))
    );
    // start-race itself is tested in tests/live.rs; an unknown week is refused before any write.
    assert_eq!(
        post(
            &f,
            json!({ "action": "start-race", "weekId": week_id + 99, "allowOffSchedule": true })
        )
        .await,
        (StatusCode::CONFLICT, error("Season không active"))
    );
    let (status, unlocked) = post(&f, json!({ "action": "unlock" })).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(unlocked["week"]["status"], "open");
    assert_eq!(unlocked["week"]["predictionsLockedAt"], Value::Null);
    // Prep is open again: the seed `lock` drew is gone (the next `lock` draws a new one).
    common::assert_no_seed_keys("unlock", &unlocked);
    assert_eq!(week_seed(&f, week_id).await, None);

    // open-week / extend-season
    assert_eq!(
        post(&f, json!({ "action": "open-week" })).await,
        (StatusCode::CONFLICT, error("Tuần hiện tại chưa resolve"))
    );
    exec(&f, r#"UPDATE "SeasonWeek" SET "status" = 'resolved'"#).await;
    let (status, opened) = post(
        &f,
        json!({ "action": "open-week", "chaosType": "DUO", "groups": [[2, 1]] }),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(opened["week"]["weekNumber"], 2);
    assert_eq!(opened["week"]["chaosPayload"], "[[2,1]]");
    assert_eq!(
        post(&f, json!({ "action": "extend-season", "weeks": 3 })).await,
        (
            StatusCode::BAD_REQUEST,
            error("Season đang có 3 tuần — số tuần mới phải lớn hơn")
        )
    );
    assert_eq!(
        post(&f, json!({ "action": "extend-season", "weeks": 2.5 })).await,
        (
            StatusCode::BAD_REQUEST,
            error("Số tuần không hợp lệ (1–52)")
        )
    );
    let (status, extended) = post(&f, json!({ "action": "extend-season" })).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(extended["season"]["weeks"], 4);

    // end-season: FK-checked champion, echo of the raw number.
    assert_eq!(
        post(&f, json!({ "action": "end-season", "championUserId": 99 }))
            .await
            .0,
        StatusCode::INTERNAL_SERVER_ERROR
    );
    exec(
        &f,
        r#"UPDATE "SeasonPlayer" SET "championshipPoints" = 5 WHERE "userId" = 2"#,
    )
    .await;
    let (status, ended) = post(&f, json!({ "action": "end-season", "championUserId": 2.9 })).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(ended["championUserId"], 2.9);
    assert_eq!(ended["season"]["championUserId"], 2);
    assert_eq!(ended["season"]["status"], "completed");
    assert_eq!(
        get(&f, PATH).await,
        (StatusCode::OK, json!({ "season": null }))
    );
    assert_eq!(
        post(&f, json!({ "action": "lock" })).await,
        (StatusCode::NOT_FOUND, error("Chưa có Season active"))
    );
    // The default key `S3` is taken by the completed season (unique key): 500 as in TS.
    assert_eq!(
        post(&f, json!({ "action": "create-season" })).await,
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            error("Season 3 action failed")
        )
    );
}

/// `SeasonWeek.raceSeed` as stored (no answer carries it).
async fn week_seed(f: &Fixture, week_id: i64) -> Option<String> {
    scalar(
        f,
        &format!(r#"SELECT "raceSeed" FROM "SeasonWeek" WHERE "id" = {week_id}"#),
    )
    .await
}

/// The stored loadout of `user_id` this week: `(itemIdsJson, status)`.
async fn stored_loadout(f: &Fixture, week_id: i64, user_id: i64) -> (String, String) {
    sqlx::query_as(
        r#"SELECT "itemIdsJson", "status" FROM "SeasonLoadout" WHERE "weekId" = ? AND "userId" = ?"#,
    )
    .bind(week_id)
    .bind(user_id)
    .fetch_one(&f.db.reader)
    .await
    .unwrap()
}

/// A season with week 1 locked, as `lock` leaves it. Returns the week id and its race seed.
async fn locked_season(f: &Fixture) -> (i64, String) {
    let (_, created) = post(f, json!({ "action": "create-season" })).await;
    let week_id = created["weekId"].as_i64().unwrap();
    let (status, locked) = post(f, json!({ "action": "lock" })).await;
    assert_eq!(status, StatusCode::OK, "{locked}");
    (week_id, week_seed(f, week_id).await.unwrap())
}

/// `unlock` drops the race seed, so prep never re-opens on a seed that is already fixed: the
/// next `lock` draws a new one and re-rolls every `auto` loadout from it.
#[tokio::test]
async fn unlock_drops_the_seed_and_relock_rerolls_auto_loadouts() {
    let f = fixture().await;
    let (_, created) = post(&f, json!({ "action": "create-season" })).await;
    let week_id = created["weekId"].as_i64().unwrap();
    // Bình picked his own loadout during prep: `lock` never touches a `ready` row.
    let ready_items = r#"["NITRO","BANANA"]"#;
    exec(
        &f,
        &format!(
            r#"INSERT INTO "SeasonLoadout" ("weekId", "seasonPlayerId", "userId", "itemIdsJson", "status", "createdAt", "updatedAt")
               SELECT {week_id}, "id", "userId", '{ready_items}', 'ready', 0, 0 FROM "SeasonPlayer" WHERE "userId" = 2"#
        ),
    )
    .await;
    let auto_users = [1_i64, 3, 4];
    let auto_items = |seed: &str, user_id: i64| -> Vec<race_protocol::ids::RaceItemId> {
        race_core::loadout::select_auto_loadout(seed, &user_id.to_string()).to_vec()
    };

    let (status, locked) = post(&f, json!({ "action": "lock" })).await;
    assert_eq!(status, StatusCode::OK, "{locked}");
    let seed_a = week_seed(&f, week_id).await.unwrap();
    for user_id in auto_users {
        let (items, status) = stored_loadout(&f, week_id, user_id).await;
        assert_eq!(status, "auto");
        assert_eq!(
            parse_item_ids(&items).unwrap(),
            auto_items(&seed_a, user_id)
        );
    }

    let (status, unlocked) = post(&f, json!({ "action": "unlock" })).await;
    assert_eq!(status, StatusCode::OK, "{unlocked}");
    assert_eq!(unlocked["week"]["status"], "open");
    let (week_status, seed, previous): (String, Option<String>, Option<String>) = sqlx::query_as(
        r#"SELECT "status", "raceSeed", "previousRaceSeeds" FROM "SeasonWeek" WHERE "id" = ?"#,
    )
    .bind(week_id)
    .fetch_one(&f.db.reader)
    .await
    .unwrap();
    // No official race ran with seed A: nothing to remember.
    assert_eq!((week_status.as_str(), seed, previous), ("open", None, None));
    // The automatic loadouts of seed A are gone with it (the prep page would show them as this
    // week's equipment); Bình's own choice stays.
    assert_eq!(
        scalar::<i64>(&f, r#"SELECT COUNT(*) FROM "SeasonLoadout""#).await,
        1
    );
    assert_eq!(
        stored_loadout(&f, week_id, 2).await,
        (ready_items.to_owned(), "ready".to_owned())
    );

    let (status, relocked) = post(&f, json!({ "action": "lock" })).await;
    assert_eq!(status, StatusCode::OK, "{relocked}");
    let seed_b = week_seed(&f, week_id).await.unwrap();
    assert_eq!(seed_b.len(), 64);
    assert_ne!(seed_b, seed_a);
    // Every `auto` row follows seed B: none of the first lock's rows survived with A's items,
    // so what `start-race` derives from the week's seed is what is stored.
    for user_id in auto_users {
        let (items, status) = stored_loadout(&f, week_id, user_id).await;
        assert_eq!(status, "auto");
        assert_eq!(
            parse_item_ids(&items).unwrap(),
            auto_items(&seed_b, user_id)
        );
        assert_eq!(items, auto_loadout_json(&seed_b, user_id));
    }
    assert_eq!(
        stored_loadout(&f, week_id, 2).await,
        (ready_items.to_owned(), "ready".to_owned())
    );
    assert_eq!(
        scalar::<i64>(&f, r#"SELECT COUNT(*) FROM "SeasonLoadout""#).await,
        4
    );

    // A seed an official race ran with is remembered when `unlock` drops it (as `reseed-week`
    // and `rerace-week` do): here the race failed while RACING, so seed B is public.
    let now = DbTime::now().to_db_string();
    exec(
        &f,
        &format!(
            r#"INSERT INTO "Race" ("id", "status", "createdAt", "isTest", "engineState", "raceSeed")
               VALUES (20, 'failed', '{now}', 0, 'RACING', '{seed_b}')"#
        ),
    )
    .await;
    let (status, unlocked) = post(&f, json!({ "action": "unlock", "weekId": week_id })).await;
    assert_eq!(status, StatusCode::OK, "{unlocked}");
    assert_eq!(week_seed(&f, week_id).await, None);
    let previous: String = scalar(&f, r#"SELECT "previousRaceSeeds" FROM "SeasonWeek""#).await;
    assert_eq!(previous, serde_json::to_string(&[&seed_b]).unwrap());
    let (status, relocked) = post(&f, json!({ "action": "lock", "weekId": week_id })).await;
    assert_eq!(status, StatusCode::OK, "{relocked}");
    let seed_c = week_seed(&f, week_id).await.unwrap();
    assert!(seed_c != seed_a && seed_c != seed_b);
    // The failed race ran with B, not with the week's seed: nothing to re-seed.
    assert_eq!(
        post(&f, json!({ "action": "reseed-week", "weekId": week_id }))
            .await
            .0,
        StatusCode::CONFLICT
    );
    // A second unlock keeps the list (seed C never raced).
    let (status, unlocked) = post(&f, json!({ "action": "unlock" })).await;
    assert_eq!(status, StatusCode::OK, "{unlocked}");
    assert_eq!(unlocked["week"]["status"], "open");
    assert_eq!(week_seed(&f, week_id).await, None);
    let previous: String = scalar(&f, r#"SELECT "previousRaceSeeds" FROM "SeasonWeek""#).await;
    assert_eq!(previous, serde_json::to_string(&[&seed_b]).unwrap());
}

/// A week that an older build re-opened still holds the seed of its first lock while `open`
/// (the old `unlock` kept it). `lock` must not reuse it: the host saw it, and prep was open.
#[tokio::test]
async fn lock_never_reuses_a_seed_left_on_an_open_week() {
    let f = fixture().await;
    let (_, created) = post(&f, json!({ "action": "create-season" })).await;
    let week_id = created["weekId"].as_i64().unwrap();
    let legacy = "ab".repeat(32);
    exec(
        &f,
        &format!(r#"UPDATE "SeasonWeek" SET "raceSeed" = '{legacy}' WHERE "id" = {week_id}"#),
    )
    .await;
    let (status, locked) = post(&f, json!({ "action": "lock" })).await;
    assert_eq!(status, StatusCode::OK, "{locked}");
    let seed = week_seed(&f, week_id).await.unwrap();
    assert_eq!(seed.len(), 64);
    assert_ne!(seed, legacy);
    // No official race ran with the legacy seed: nothing to remember.
    assert_eq!(
        scalar::<Option<String>>(&f, r#"SELECT "previousRaceSeeds" FROM "SeasonWeek""#).await,
        None
    );
    for user_id in [1_i64, 2, 3, 4] {
        let (items, status) = stored_loadout(&f, week_id, user_id).await;
        assert_eq!(status, "auto");
        assert_eq!(items, auto_loadout_json(&seed, user_id));
    }

    // The same state after a race that failed while RACING on the legacy seed: it is public,
    // so it is remembered when the lock replaces it.
    exec(
        &f,
        &format!(
            r#"UPDATE "SeasonWeek" SET "status" = 'open', "raceSeed" = '{legacy}' WHERE "id" = {week_id}"#
        ),
    )
    .await;
    let now = DbTime::now().to_db_string();
    exec(
        &f,
        &format!(
            r#"INSERT INTO "Race" ("id", "status", "createdAt", "isTest", "engineState", "raceSeed")
               VALUES (21, 'failed', '{now}', 0, 'RACING', '{legacy}')"#
        ),
    )
    .await;
    let (status, locked) = post(&f, json!({ "action": "lock" })).await;
    assert_eq!(status, StatusCode::OK, "{locked}");
    let second = week_seed(&f, week_id).await.unwrap();
    assert!(second != legacy && second != seed);
    let previous: String = scalar(&f, r#"SELECT "previousRaceSeeds" FROM "SeasonWeek""#).await;
    assert_eq!(previous, serde_json::to_string(&[&legacy]).unwrap());
}

/// D17: no admin answer carries `raceSeed`, `previousRaceSeeds` or `chaosSeed`, at any depth,
/// and none carries a stored seed under another name.
#[tokio::test]
async fn admin_answers_never_carry_a_seed() {
    let f = fixture().await;
    let mut answers: Vec<(String, Value)> = Vec::new();
    // Every seed the DB held after any step: `unlock` and `set-chaos` throw seeds away, and an
    // answer must not carry those either, under any key.
    let seeds: std::cell::RefCell<std::collections::BTreeSet<String>> =
        std::cell::RefCell::default();
    let note_seeds = async || {
        let rows: Vec<(Option<String>, Option<String>, Option<String>)> = sqlx::query_as(
            r#"SELECT "raceSeed", "chaosSeed", "previousRaceSeeds" FROM "SeasonWeek""#,
        )
        .fetch_all(&f.db.reader)
        .await
        .unwrap();
        let mut seeds = seeds.borrow_mut();
        for (race_seed, chaos_seed, previous) in rows {
            seeds.extend(race_seed);
            seeds.extend(chaos_seed);
            if let Some(previous) = previous {
                seeds.extend(serde_json::from_str::<Vec<String>>(&previous).unwrap());
            }
        }
    };
    let call = async |answers: &mut Vec<(String, Value)>, body: Value| -> Value {
        let (status, answer) = post(&f, body.clone()).await;
        assert!(status.is_success(), "{body} → {status} {answer}");
        answers.push((body.to_string(), answer.clone()));
        note_seeds().await;
        answer
    };
    let created = call(&mut answers, json!({ "action": "create-season" })).await;
    let week_id = created["weekId"].as_i64().unwrap();
    for body in [
        json!({ "action": "toggle-skip", "weekId": week_id, "userId": 3 }),
        json!({ "action": "toggle-skip", "weekId": week_id, "userId": 3 }),
        json!({ "action": "set-chaos", "weekId": week_id }),
        json!({ "action": "set-chaos", "weekId": week_id, "chaosType": "BOUNTY_HUNT", "targetUserId": 2 }),
        json!({ "action": "lock" }),
        json!({ "action": "set-chaos", "weekId": week_id, "chaosType": "DUO", "groups": [[1, 2]] }),
        json!({ "action": "unlock" }),
        json!({ "action": "lock", "weekId": week_id }),
    ] {
        call(&mut answers, body).await;
    }
    // reseed-week: the week's race failed while RACING.
    let seed = week_seed(&f, week_id).await.unwrap();
    let now = DbTime::now().to_db_string();
    exec(
        &f,
        &format!(
            r#"INSERT INTO "Race" ("id", "status", "createdAt", "isTest", "engineState", "raceSeed")
               VALUES (30, 'failed', '{now}', 0, 'RACING', '{seed}')"#
        ),
    )
    .await;
    call(
        &mut answers,
        json!({ "action": "reseed-week", "weekId": week_id }),
    )
    .await;
    for uri in [PATH.to_owned(), format!("{PATH}?report=ops")] {
        let (status, answer) = get(&f, &uri).await;
        assert_eq!(status, StatusCode::OK, "{uri}");
        answers.push((format!("GET {uri}"), answer));
    }
    // open-week needs the current week resolved (rerace-week is covered in tests/live.rs, where
    // a race can run).
    exec(&f, r#"UPDATE "SeasonWeek" SET "status" = 'resolved'"#).await;
    let opened = call(&mut answers, json!({ "action": "open-week" })).await;
    call(&mut answers, json!({ "action": "extend-season" })).await;
    call(&mut answers, json!({ "action": "end-season" })).await;

    // Three race seeds of week 1 (two locks and a re-seed) and the Chaos seeds of every draw.
    note_seeds().await;
    let seeds = seeds.into_inner();
    assert!(seeds.len() >= 6, "{seeds:?}");
    assert_eq!(answers.len(), 15);
    for (what, answer) in &answers {
        common::assert_no_seed_keys(what, answer);
        let text = answer.to_string();
        for seed in &seeds {
            assert!(
                !text.contains(seed.as_str()),
                "{what} carries a seed: {text}"
            );
        }
    }

    // The `week` object is an allowlist: a new column reaches the answer only on purpose.
    assert_eq!(
        opened["week"]
            .as_object()
            .unwrap()
            .keys()
            .map(String::as_str)
            .collect::<Vec<_>>(),
        [
            "id",
            "seasonId",
            "weekNumber",
            "status",
            "chaosType",
            "chaosTargetUserId",
            "chaosTargetUserId2",
            "chaosPayload",
            "chaosRevealedAt",
            "predictionsLockedAt",
            "raceId",
            "recap",
            "resolvedAt",
            "skippedPlayerIdsJson",
            "createdAt",
            "updatedAt",
        ]
    );
}

#[tokio::test]
async fn reseed_week_after_a_failed_race() {
    let f = fixture().await;
    let (week_id, seed) = locked_season(&f).await;
    let refused = (
        StatusCode::CONFLICT,
        error("Chỉ re-seed được khi tuần đang locked và race gần nhất của seed hiện tại đã failed"),
    );
    assert_eq!(
        post(&f, json!({ "action": "reseed-week" })).await,
        (StatusCode::BAD_REQUEST, error("weekId là bắt buộc"))
    );
    assert_eq!(
        post(&f, json!({ "action": "reseed-week", "weekId": 999 })).await,
        (StatusCode::NOT_FOUND, error("Tuần không tồn tại"))
    );
    // No race ran with this seed yet.
    assert_eq!(
        post(&f, json!({ "action": "reseed-week", "weekId": week_id })).await,
        refused
    );
    let now = DbTime::now().to_db_string();
    // A finished race, then a test race with the same seed: neither allows a re-seed.
    exec(
        &f,
        &format!(
            r#"INSERT INTO "Race" ("id", "status", "createdAt", "isTest", "engineState", "raceSeed")
               VALUES (10, 'finished', '{now}', 0, 'RESOLVED', '{seed}'), (11, 'failed', '{now}', 1, 'LOCKED', '{seed}')"#
        ),
    )
    .await;
    assert_eq!(
        post(&f, json!({ "action": "reseed-week", "weekId": week_id })).await,
        refused
    );
    // A race that failed after it finished (shown live, or resolution failed) is never re-rolled.
    let finished_refusal = (
        StatusCode::CONFLICT,
        error(
            "Race gần nhất của seed hiện tại đã chạy xong (đã phát live hoặc đã resolve): không re-seed được",
        ),
    );
    for (id, engine_state) in [(12, "FINISHED"), (13, "RESOLVED"), (14, "ARCHIVED")] {
        exec(
            &f,
            &format!(
                r#"INSERT INTO "Race" ("id", "status", "createdAt", "isTest", "engineState", "raceSeed")
                   VALUES ({id}, 'failed', '{now}', 0, '{engine_state}', '{seed}')"#
            ),
        )
        .await;
        assert_eq!(
            post(&f, json!({ "action": "reseed-week", "weekId": week_id })).await,
            finished_refusal,
            "{engine_state}"
        );
    }
    // Pre-finish engine state, but a CHAOS_RESOLVED event exists: refused too.
    exec(
        &f,
        &format!(
            r#"INSERT INTO "Race" ("id", "status", "createdAt", "isTest", "engineState", "raceSeed")
               VALUES (15, 'failed', '{now}', 0, 'RACING', '{seed}');
               INSERT INTO "RaceEngineEvent" ("raceId", "type", "tick", "timestampWithinRaceMs", "metadataJson", "createdAt")
               VALUES (15, 'CHAOS_RESOLVED', 0, 0, '{{}}', '{now}')"#
        ),
    )
    .await;
    assert_eq!(
        post(&f, json!({ "action": "reseed-week", "weekId": week_id })).await,
        finished_refusal
    );
    // The latest official race with the seed failed while racing (the week went back to locked,
    // raceId NULL).
    exec(
        &f,
        &format!(
            r#"INSERT INTO "Race" ("id", "status", "createdAt", "isTest", "engineState", "raceSeed")
               VALUES (16, 'failed', '{now}', 0, 'RACING', '{seed}')"#
        ),
    )
    .await;
    // A resolved week is never re-seeded, whatever its races say.
    exec(
        &f,
        &format!(r#"UPDATE "SeasonWeek" SET "resolvedAt" = '{now}'"#),
    )
    .await;
    assert_eq!(
        post(&f, json!({ "action": "reseed-week", "weekId": week_id })).await,
        refused
    );
    exec(&f, r#"UPDATE "SeasonWeek" SET "resolvedAt" = NULL"#).await;
    let (status, body) = post(&f, json!({ "action": "reseed-week", "weekId": week_id })).await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(body["failedRaceId"], 16);
    assert_eq!(body["previousRaceSeedCount"], 1);
    assert_eq!(body["weekId"], week_id);
    let new_seed: String = scalar(&f, r#"SELECT "raceSeed" FROM "SeasonWeek""#).await;
    assert_ne!(new_seed, seed);
    // The answer carries a commitment, never a seed (D17).
    assert_eq!(
        body["seedCommit"].as_str().unwrap(),
        autoduck_server::season3::admin::seed::seed_commit(&new_seed)
    );
    let text = body.to_string();
    assert!(!text.contains(&new_seed) && !text.contains(&seed), "{text}");
    assert_eq!(
        body.as_object().unwrap().keys().collect::<Vec<_>>(),
        [
            "ok",
            "weekId",
            "seedCommit",
            "failedRaceId",
            "previousRaceSeedCount"
        ]
    );
    let status_now: String = scalar(&f, r#"SELECT "status" FROM "SeasonWeek""#).await;
    assert_eq!(status_now, "locked");
    let stored: String = scalar(&f, r#"SELECT "previousRaceSeeds" FROM "SeasonWeek""#).await;
    assert_eq!(stored, serde_json::to_string(&[&seed]).unwrap());
    // Auto loadouts follow the new seed.
    let items: String = scalar(
        &f,
        r#"SELECT "itemIdsJson" FROM "SeasonLoadout" WHERE "userId" = 2"#,
    )
    .await;
    assert_eq!(items, auto_loadout_json(&new_seed, 2));
    // Nothing failed with the new seed: refused again.
    assert_eq!(
        post(&f, json!({ "action": "reseed-week", "weekId": week_id })).await,
        refused
    );
    // An open week is refused.
    exec(&f, r#"UPDATE "SeasonWeek" SET "status" = 'open'"#).await;
    assert_eq!(
        post(&f, json!({ "action": "reseed-week", "weekId": week_id })).await,
        refused
    );
}

#[tokio::test]
async fn ops_report_and_replay_track_gate() {
    let f = fixture().await;
    let now = DbTime::now().to_db_string();
    exec(
        &f,
        &format!(
            r#"INSERT INTO "Race" ("id", "status", "createdAt", "isTest", "engineState", "engineVersion", "balanceVersion", "engineConfigJson")
               VALUES (1, 'finished', '{now}', 0, 'RESOLVED', '1.2.0', 'S3.15', '{{}}'),
                      (2, 'finished', '{now}', 1, 'RESOLVED', '1.2.0', 'S3.15', '{{}}'),
                      (3, 'failed', '{now}', 0, 'FINISHED', '1.2.0', 'S3.15', '{{}}'),
                      (4, 'finished', '{now}', 0, 'FINISHED', NULL, NULL, NULL);
               INSERT INTO "RaceReplayTrack" ("raceId", "format", "source", "fidelity", "engineImpl", "engineVersion",
                      "balanceVersion", "trackVersion", "tickRate", "tickCount", "createdAt")
               VALUES (2, 'dtrk/1', 'LIVE_TS', 'RECORDED', 'ts', '1.2.0', 'S3.15', 'river-01-v2', 30, 100, '{now}')"#
        ),
    )
    .await;
    let (status, report) = get(&f, &format!("{PATH}?report=ops")).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(report["report"], "ops");
    assert_eq!(report["inFlightRaces"][0]["id"], 3);
    assert_eq!(
        report["replayTrackGate"],
        json!({ "missingCount": 1, "missing": [{ "raceId": 1, "balanceVersion": "S3.15" }] })
    );
    assert_eq!(
        report["replayTrackFidelity"],
        json!([{ "fidelity": "RECORDED", "balanceVersion": "S3.15", "isTest": true, "count": 1 }])
    );
    // Group-by order: isTest, status, then NULL versions first.
    let counts: Vec<(Value, Value, Value)> = report["raceCounts"]
        .as_array()
        .unwrap()
        .iter()
        .map(|row| {
            (
                row["isTest"].clone(),
                row["status"].clone(),
                row["engineVersion"].clone(),
            )
        })
        .collect();
    assert_eq!(
        counts,
        [
            (json!(false), json!("failed"), json!("1.2.0")),
            (json!(false), json!("finished"), Value::Null),
            (json!(false), json!("finished"), json!("1.2.0")),
            (json!(true), json!("finished"), json!("1.2.0")),
        ]
    );
    let unauthorized = Request::builder()
        .uri(format!("{PATH}?report=ops"))
        .body(Body::empty())
        .unwrap();
    assert_eq!(send(&f, unauthorized).await.0, StatusCode::UNAUTHORIZED);
}

/// The admin actions on a bootstrapped dev.db copy (`AUTODUCK_TEST_DEV_DB`).
#[tokio::test]
async fn dev_db_copy_admin_actions() {
    let dir = tempfile::tempdir().unwrap();
    let Some(path) = common::dev_db_copy(dir.path()).await else {
        return;
    };
    let f = open(dir, &path).await;
    let (status, dashboard) = get(&f, PATH).await;
    assert_eq!(status, StatusCode::OK);
    let Some(week) = dashboard["weeks"]
        .as_array()
        .and_then(|weeks| weeks.last())
        .cloned()
    else {
        eprintln!("dev.db copy has no active season; nothing to check");
        return;
    };
    assert_eq!(
        get(&f, &format!("{PATH}?report=ops")).await.0,
        StatusCode::OK
    );
    let week_id = week["id"].as_i64().unwrap();
    let players = dashboard["players"].as_array().unwrap();
    let user_id = players.last().unwrap()["id"].as_i64().unwrap();
    if week["status"] == "open" {
        for body in [
            json!({ "action": "toggle-skip", "weekId": week_id, "userId": user_id }),
            json!({ "action": "toggle-skip", "weekId": week_id, "userId": user_id }),
            json!({ "action": "set-chaos", "weekId": week_id }),
            json!({ "action": "set-chaos", "weekId": week_id, "chaosType": "CONSTRUCTORS" }),
            json!({ "action": "lock", "weekId": week_id }),
            json!({ "action": "unlock", "weekId": week_id }),
        ] {
            let (status, response) = post(&f, body.clone()).await;
            assert_eq!(status, StatusCode::OK, "{body} → {response}");
        }
    }
    assert_eq!(
        post(&f, json!({ "action": "reseed-week", "weekId": week_id }))
            .await
            .0,
        StatusCode::CONFLICT
    );
    let (status, extended) = post(&f, json!({ "action": "extend-season" })).await;
    assert_eq!(status, StatusCode::OK, "{extended}");
    let (status, ended) = post(&f, json!({ "action": "end-season" })).await;
    assert_eq!(status, StatusCode::OK, "{ended}");
    let (status, created) = post(&f, json!({ "action": "create-season", "key": "S-test" })).await;
    assert_eq!(status, StatusCode::CREATED, "{created}");
    assert_eq!(
        created["players"].as_array().unwrap().len(),
        usize::try_from(scalar::<i64>(&f, r#"SELECT COUNT(*) FROM "User""#).await).unwrap()
    );
    let (status, dashboard) = get(&f, PATH).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(dashboard["season"]["key"], "S-test");
}
