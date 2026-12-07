#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::Serialize;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tarkov_core::db::{self, IconStats, Mode, PageIssue, UserState};
use tarkov_core::gamedata::GameObjective;
use tarkov_core::itemdb::ItemDb;
use tarkov_core::parsers::items::{Ammo, AmmoWeapon, Medical, Provision};
use std::collections::HashMap;
use tarkov_core::parsers::quest::{Quest, Trader};
use tarkov_core::parsers::story::StoryChapter;
use tarkov_core::positions::{MapInfo, TaskPoint};
use tarkov_core::sync;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

/// Default global hotkey that brings the app to the front (or hides it again).
const DEFAULT_HOTKEY: &str = "Ctrl+Shift+T";

/// Progress profiles, each with its own user DB. "pvp" keeps the original `user.db`, which also
/// holds the app settings (hotkey, contact, selected profile) for every profile.
const PROFILES: [&str; 3] = ["pvp", "pve", "season"];
const DEFAULT_PROFILE: &str = "pvp";

fn profile_file(profile: &str) -> &'static str {
    match profile {
        "pve" => "user_pve.db",
        "season" => "user_season.db",
        _ => "user.db",
    }
}

struct AppState {
    dir: PathBuf,
    syncing: AtomicBool,
    profile: Mutex<String>,
}

impl AppState {
    fn wiki(&self) -> PathBuf {
        self.dir.join("wiki.db")
    }
    /// app settings (shared by all profiles)
    fn settings(&self) -> PathBuf {
        self.dir.join("user.db")
    }
    fn profile(&self) -> String {
        self.profile.lock().map(|p| p.clone()).unwrap_or_else(|_| DEFAULT_PROFILE.into())
    }
    /// progress of the selected profile
    fn user(&self) -> PathBuf {
        self.dir.join(profile_file(&self.profile()))
    }
    /// game data of the selected profile: PvE has its own objectives and map points
    fn mode(&self) -> Mode {
        if self.profile() == "pve" { Mode::Pve } else { Mode::Regular }
    }
}

type CmdResult<T> = Result<T, String>;

fn err<E: std::fmt::Display>(e: E) -> String {
    format!("{e:#}")
}

#[derive(Serialize)]
struct WikiData {
    tasks: Vec<Quest>,
    ammo: Vec<Ammo>,
    ammo_weapons: Vec<AmmoWeapon>,
    provisions: Vec<Provision>,
    medical: Vec<Medical>,
    traders: Vec<Trader>,
    /// item page title -> icon file (reward / required items of quests)
    item_icons: HashMap<String, String>,
    /// icon file name -> thumbnail URL ("" when the wiki has no such file)
    files: HashMap<String, String>,
    /// unix seconds of the last completed sync
    last_sync: Option<i64>,
    /// wiki quest id -> the game's objective list (English / Japanese)
    game_objectives: HashMap<String, Vec<GameObjective>>,
    /// English item name (wiki title or in-game name) -> Japanese name
    item_ja: HashMap<String, String>,
    item_names_error: Option<String>,
    /// main story chapters in wiki order
    story: Vec<StoryChapter>,
    item_db_error: Option<String>,
}

#[tauri::command]
async fn get_wiki_data(state: State<'_, AppState>) -> CmdResult<WikiData> {
    let c = db::open_wiki(&state.wiki()).map_err(err)?;
    Ok(WikiData {
        tasks: db::all_quests(&c).map_err(err)?,
        ammo: db::all_ammo(&c).map_err(err)?,
        ammo_weapons: db::all_ammo_weapons(&c).map_err(err)?,
        provisions: db::all_provisions(&c).map_err(err)?,
        medical: db::all_medical(&c).map_err(err)?,
        traders: db::all_traders(&c).map_err(err)?,
        item_icons: db::item_icons_map(&c).map_err(err)?,
        files: db::files_map(&c).map_err(err)?,
        last_sync: db::meta_get(&c, "last_sync").map_err(err)?.and_then(|s| s.parse().ok()),
        game_objectives: {
            let m = db::all_game_objectives(&c, state.mode()).map_err(err)?;
            // PvE data not synced yet: show the PvP data rather than nothing
            if m.is_empty() { db::all_game_objectives(&c, Mode::Regular).map_err(err)? } else { m }
        },
        item_ja: db::item_names_ja(&c).map_err(err)?,
        item_names_error: db::meta_get(&c, "item_names_last_error").map_err(err)?.filter(|e| !e.is_empty()),
        story: db::all_chapters(&c).map_err(err)?,
        item_db_error: db::meta_get(&c, "item_db_last_error").map_err(err)?.filter(|e| !e.is_empty()),
    })
}

/// All items with offers, barters, crafts and prices for the selected profile's game mode
/// (PvE falls back to the PvP data until it is synced). `None` before the first sync.
#[tauri::command]
async fn get_item_db(state: State<'_, AppState>) -> CmdResult<Option<ItemDb>> {
    let c = db::open_wiki(&state.wiki()).map_err(err)?;
    match db::item_db(&c, state.mode()).map_err(err)? {
        Some(d) => Ok(Some(d)),
        None => db::item_db(&c, Mode::Regular).map_err(err),
    }
}

/// Download the current flea market prices for the selected profile's game mode (PvE falls
/// back to the PvP data until it is synced, like `get_item_db`). Not while a sync is running.
#[tauri::command]
async fn refresh_prices(state: State<'_, AppState>) -> CmdResult<ItemDb> {
    if state.syncing.swap(true, Ordering::SeqCst) {
        return Err("同期中です。終わってから更新してください / A sync is running: try again when it is done".into());
    }
    let res = async {
        let contact = {
            let c = db::open_user(&state.settings())?;
            db::setting_get(&c, "contact")?.unwrap_or_default()
        };
        let wiki = state.wiki();
        let mode = {
            let c = db::open_wiki(&wiki)?;
            if db::item_db(&c, state.mode())?.is_some() { state.mode() } else { Mode::Regular }
        };
        sync::refresh_prices(&wiki, &contact, mode).await
    }
    .await;
    state.syncing.store(false, Ordering::SeqCst);
    res.map_err(err)
}

#[tauri::command]
async fn get_issues(state: State<'_, AppState>) -> CmdResult<Vec<PageIssue>> {
    db::issues(&db::open_wiki(&state.wiki()).map_err(err)?).map_err(err)
}

#[derive(Serialize)]
struct MapData {
    maps: Vec<MapInfo>,
    points: Vec<TaskPoint>,
    /// last sync's summary (JSON) and error text, if any
    stats: Option<serde_json::Value>,
    last_error: Option<String>,
    pve_error: Option<String>,
}

#[tauri::command]
async fn get_map_data(state: State<'_, AppState>) -> CmdResult<MapData> {
    let c = db::open_wiki(&state.wiki()).map_err(err)?;
    Ok(MapData {
        maps: db::all_map_info(&c).map_err(err)?,
        points: {
            let p = db::all_task_points(&c, state.mode()).map_err(err)?;
            if p.is_empty() { db::all_task_points(&c, Mode::Regular).map_err(err)? } else { p }
        },
        stats: db::meta_get(&c, "points_stats").map_err(err)?.and_then(|s| serde_json::from_str(&s).ok()),
        last_error: db::meta_get(&c, "points_last_error").map_err(err)?.filter(|e| !e.is_empty()),
        pve_error: db::meta_get(&c, "points_pve_last_error").map_err(err)?.filter(|e| !e.is_empty()),
    })
}

#[tauri::command]
async fn get_icon_stats(state: State<'_, AppState>) -> CmdResult<IconStats> {
    db::icon_stats(&db::open_wiki(&state.wiki()).map_err(err)?).map_err(err)
}

#[tauri::command]
async fn get_user_state(state: State<'_, AppState>) -> CmdResult<UserState> {
    db::user_state(&db::open_user(&state.user()).map_err(err)?).map_err(err)
}

#[tauri::command]
async fn set_task_status(state: State<'_, AppState>, task_id: String, status: String) -> CmdResult<()> {
    if !["todo", "planned", "done"].contains(&status.as_str()) {
        return Err("invalid status".into());
    }
    db::set_status(&db::open_user(&state.user()).map_err(err)?, &task_id, &status).map_err(err)
}

#[tauri::command]
async fn create_tag(state: State<'_, AppState>, name: String, color: String) -> CmdResult<()> {
    if name.trim().is_empty() {
        return Ok(());
    }
    db::create_tag(&db::open_user(&state.user()).map_err(err)?, &name, &color).map_err(err)
}

#[tauri::command]
async fn delete_tag(state: State<'_, AppState>, id: i64) -> CmdResult<()> {
    db::delete_tag(&db::open_user(&state.user()).map_err(err)?, id).map_err(err)
}

#[tauri::command]
async fn toggle_task_tag(state: State<'_, AppState>, task_id: String, tag_id: i64) -> CmdResult<()> {
    db::toggle_task_tag(&db::open_user(&state.user()).map_err(err)?, &task_id, tag_id).map_err(err)
}

#[tauri::command]
async fn finish_raid(state: State<'_, AppState>, map: String, done: Vec<String>) -> CmdResult<()> {
    db::finish_raid(&db::open_user(&state.user()).map_err(err)?, &map, &done).map_err(err)
}

#[tauri::command]
async fn set_objective_progress(state: State<'_, AppState>, task_id: String, key: String, count: i64) -> CmdResult<()> {
    db::set_objective_progress(&db::open_user(&state.user()).map_err(err)?, &task_id, &key, count).map_err(err)
}

// ---------- profiles ----------

#[tauri::command]
async fn get_profile(state: State<'_, AppState>) -> CmdResult<String> {
    Ok(state.profile())
}

#[tauri::command]
async fn set_profile(app: AppHandle, state: State<'_, AppState>, profile: String) -> CmdResult<()> {
    if !PROFILES.contains(&profile.as_str()) {
        return Err("invalid profile".into());
    }
    db::setting_set(&db::open_user(&state.settings()).map_err(err)?, "profile", &profile).map_err(err)?;
    *state.profile.lock().map_err(err)? = profile.clone();
    let _ = app.emit("profile-changed", profile);
    Ok(())
}

/// Forget the progress of one profile (any profile, not only the selected one).
#[tauri::command]
async fn reset_profile(state: State<'_, AppState>, profile: String) -> CmdResult<()> {
    if !PROFILES.contains(&profile.as_str()) {
        return Err("invalid profile".into());
    }
    db::reset_user(&db::open_user(&state.dir.join(profile_file(&profile))).map_err(err)?).map_err(err)
}

// ---------- global hotkey ----------

/// Bring the main window to the front, or minimize it when it already is (focus goes back to the game).
fn toggle_main(app: &AppHandle) {
    let Some(w) = app.get_webview_window("main") else { return };
    let shown = w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false);
    if shown && w.is_focused().unwrap_or(false) {
        let _ = w.minimize();
    } else {
        let _ = w.unminimize();
        let _ = w.show();
        // briefly topmost: helps Windows let a background app take the foreground
        let _ = w.set_always_on_top(true);
        let _ = w.set_focus();
        let _ = w.set_always_on_top(false);
        let _ = app.emit("hotkey-shown", ());
    }
}

/// Replace the registered hotkey. An empty string disables it.
fn apply_hotkey(app: &AppHandle, key: &str) -> Result<(), String> {
    let gs = app.global_shortcut();
    let key = key.trim();
    let parsed = if key.is_empty() { None } else { Some(key.parse::<Shortcut>().map_err(|e| format!("キーを読み取れません / Invalid key: {e}"))?) };
    gs.unregister_all().map_err(err)?;
    if let Some(sc) = parsed {
        gs.register(sc).map_err(|e| format!("登録できませんでした(他のアプリが使用中の可能性)/ Could not register (maybe used by another app): {e}"))?;
    }
    Ok(())
}

fn saved_hotkey(state: &AppState) -> String {
    db::open_user(&state.settings())
        .ok()
        .and_then(|c| db::setting_get(&c, "hotkey").ok().flatten())
        .unwrap_or_else(|| DEFAULT_HOTKEY.to_string())
}

#[tauri::command]
async fn get_hotkey(state: State<'_, AppState>) -> CmdResult<String> {
    Ok(saved_hotkey(&state))
}

#[tauri::command]
async fn set_hotkey(app: AppHandle, state: State<'_, AppState>, key: String) -> CmdResult<()> {
    let old = saved_hotkey(&state);
    if let Err(e) = apply_hotkey(&app, &key) {
        let _ = apply_hotkey(&app, &old);
        return Err(e);
    }
    db::setting_set(&db::open_user(&state.settings()).map_err(err)?, "hotkey", key.trim()).map_err(err)
}

#[tauri::command]
async fn get_contact(state: State<'_, AppState>) -> CmdResult<String> {
    let c = db::open_user(&state.settings()).map_err(err)?;
    Ok(db::setting_get(&c, "contact").map_err(err)?.unwrap_or_default())
}

#[tauri::command]
async fn set_contact(state: State<'_, AppState>, contact: String) -> CmdResult<()> {
    db::setting_set(&db::open_user(&state.settings()).map_err(err)?, "contact", contact.trim()).map_err(err)
}

/// Open the wiki's interactive map for `map` in a separate window (reused if already open).
#[tauri::command]
async fn open_map(app: AppHandle, map: String) -> CmdResult<()> {
    let page = format!("https://escapefromtarkov.fandom.com/wiki/Map:{}", map.trim().replace(' ', "_"));
    let url: tauri::Url = page.parse().map_err(err)?;
    let title = format!("Map: {}", map.trim());
    if let Some(w) = app.get_webview_window("map") {
        let target = serde_json::to_string(&page).map_err(err)?;
        w.eval(&format!("window.location.href = {target}")).map_err(err)?;
        let _ = w.set_title(&title);
        let _ = w.show();
        let _ = w.set_focus();
    } else {
        tauri::WebviewWindowBuilder::new(&app, "map", tauri::WebviewUrl::External(url))
            .title(title)
            .inner_size(1200.0, 860.0)
            .build()
            .map_err(err)?;
    }
    Ok(())
}

#[tauri::command]
async fn start_sync(app: AppHandle, state: State<'_, AppState>) -> CmdResult<()> {
    if state.syncing.swap(true, Ordering::SeqCst) {
        return Err("同期はすでに実行中です / Sync is already running".into());
    }
    let contact = {
        let c = db::open_user(&state.settings()).map_err(err)?;
        db::setting_get(&c, "contact").map_err(err)?.unwrap_or_default()
    };
    let wiki = state.wiki();
    tauri::async_runtime::spawn(async move {
        let emitter = app.clone();
        let res = sync::run(&wiki, &contact, move |p| {
            let _ = emitter.emit("sync-progress", p);
        })
        .await;
        app.state::<AppState>().syncing.store(false, Ordering::SeqCst);
        let payload = match res {
            Ok(()) => serde_json::json!({ "ok": true }),
            Err(e) => serde_json::json!({ "ok": false, "error": format!("{e:#}") }),
        };
        let _ = app.emit("sync-finished", payload);
    });
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        toggle_main(app);
                    }
                })
                .build(),
        )
        // icon://localhost/<file name>  ->  image bytes cached in wiki.db
        .register_uri_scheme_protocol("icon", |ctx, request| {
            let name = percent_encoding::percent_decode_str(request.uri().path().trim_start_matches('/'))
                .decode_utf8_lossy()
                .to_string();
            let found = ctx.app_handle().try_state::<AppState>().and_then(|st| {
                let c = db::open_wiki(&st.wiki()).ok()?;
                db::get_image(&c, &name).ok().flatten()
            });
            match found {
                Some((mime, data)) => tauri::http::Response::builder()
                    .header("Content-Type", mime)
                    .header("Access-Control-Allow-Origin", "*")
                    .header("Cache-Control", "max-age=3600")
                    .body(data)
                    .unwrap(),
                None => tauri::http::Response::builder().status(404).body(Vec::new()).unwrap(),
            }
        })
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let profile = db::open_user(&dir.join("user.db"))
                .ok()
                .and_then(|c| db::setting_get(&c, "profile").ok().flatten())
                .filter(|p| PROFILES.contains(&p.as_str()))
                .unwrap_or_else(|| DEFAULT_PROFILE.into());
            app.manage(AppState { dir, syncing: AtomicBool::new(false), profile: Mutex::new(profile) });
            let key = saved_hotkey(&app.state::<AppState>());
            if let Err(e) = apply_hotkey(app.handle(), &key) {
                eprintln!("global hotkey {key:?}: {e}");
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_wiki_data,
            get_item_db,
            refresh_prices,
            get_issues,
            get_icon_stats,
            get_map_data,
            get_user_state,
            set_task_status,
            create_tag,
            delete_tag,
            toggle_task_tag,
            finish_raid,
            set_objective_progress,
            get_profile,
            set_profile,
            reset_profile,
            get_hotkey,
            set_hotkey,
            get_contact,
            set_contact,
            open_map,
            start_sync
        ])
        .run(tauri::generate_context!())
        .expect("error while running Tarkov Helper");
}
