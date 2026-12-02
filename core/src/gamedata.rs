//! Localized game data from `json.tarkov.dev`: each quest's official objective list (English and
//! Japanese text, counts, found-in-raid flags) and Japanese item names.
//!
//! The JSON comes in two parts: `tasks` / `items` hold the data with translation keys in place of
//! text, and `tasks_<lang>` / `items_<lang>` map those keys to text (`{"data": {key: text}}`).
use crate::positions::{map_name, pct_decode, task_id_from_link};
use anyhow::{anyhow, Result};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{HashMap, HashSet};

/// One objective of a quest as the game defines it.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct GameObjective {
    /// game objective id (progress is saved under this)
    pub id: String,
    /// same vocabulary as the wiki parser: kill / handover / find / extract / place / gunsmith / other
    pub kind: String,
    /// tarkov.dev objective type (shoot, giveItem, visit, ...)
    pub kind_raw: String,
    /// how many times it has to be done; `None` = once
    pub count: Option<u32>,
    pub fir: bool,
    pub optional: bool,
    pub text_en: String,
    pub text_ja: String,
    /// wiki map names
    pub maps: Vec<String>,
}

/// tarkov.dev objective type -> the kind names the UI already colours.
pub fn kind_of(raw: &str) -> &'static str {
    match raw {
        "shoot" => "kill",
        "giveItem" | "giveQuestItem" | "sellItem" => "handover",
        "findItem" | "findQuestItem" => "find",
        "extract" => "extract",
        "visit" | "mark" | "plantItem" | "plantQuestItem" => "place",
        "buildWeapon" => "gunsmith",
        _ => "other",
    }
}

fn dict(json: Option<&str>) -> HashMap<String, String> {
    json.and_then(|j| serde_json::from_str::<Value>(j).ok())
        .and_then(|v| {
            v.get("data")?.as_object().map(|m| {
                m.iter().filter_map(|(k, v)| Some((k.clone(), v.as_str()?.to_string()))).collect()
            })
        })
        .unwrap_or_default()
}

/// Objectives of every quest, keyed by wiki quest id. Quests not in `known` (when given) are skipped.
pub fn parse_game_objectives(
    tasks_json: &str,
    en_json: Option<&str>,
    ja_json: Option<&str>,
    known: Option<&HashSet<String>>,
) -> Result<HashMap<String, Vec<GameObjective>>> {
    let v: Value = serde_json::from_str(tasks_json)?;
    let tasks = v.pointer("/data/tasks").and_then(Value::as_object).ok_or_else(|| anyhow!("unexpected tasks JSON (no data.tasks)"))?;
    let en = dict(en_json);
    let ja = dict(ja_json);
    let mut out: HashMap<String, Vec<GameObjective>> = HashMap::new();
    for t in tasks.values() {
        let Some(id) = t["wikiLink"].as_str().and_then(task_id_from_link) else { continue };
        if known.is_some_and(|k| !k.contains(&id)) {
            continue;
        }
        let mut list = Vec::new();
        for o in t["objectives"].as_array().into_iter().flatten() {
            let raw = o["type"].as_str().unwrap_or("").to_string();
            let key = o["description"].as_str().unwrap_or("");
            let text_en = en.get(key).cloned().unwrap_or_default();
            let text_ja = ja.get(key).cloned().unwrap_or_default();
            if text_en.is_empty() && text_ja.is_empty() {
                continue; // hidden / technical objectives have no text
            }
            let mut maps: Vec<String> = Vec::new();
            for m in o["maps"].as_array().into_iter().flatten().filter_map(|m| m.as_str()).filter_map(map_name) {
                if !maps.iter().any(|x| x == m) {
                    maps.push(m.to_string());
                }
            }
            list.push(GameObjective {
                id: o["id"].as_str().unwrap_or("").to_string(),
                kind: kind_of(&raw).to_string(),
                kind_raw: raw,
                count: o["count"].as_u64().map(|n| n as u32).filter(|&n| n > 1),
                fir: o["foundInRaid"].as_bool().unwrap_or(false),
                optional: o["optional"].as_bool().unwrap_or(false),
                text_en,
                text_ja,
                maps,
            });
        }
        if !list.is_empty() {
            out.insert(id, list);
        }
    }
    Ok(out)
}

/// The page title a wiki link points at ("…/wiki/Salewa_first_aid_kit" -> "Salewa first aid kit").
fn wiki_title(link: &str) -> Option<String> {
    let tail = link.split("/wiki/").nth(1)?;
    let tail = tail.split(['#', '?']).next()?;
    Some(pct_decode(tail).replace('_', " "))
}

/// English item name -> Japanese name, for items whose Japanese name differs.
/// Keyed both by the wiki page title and by the English in-game name, since the app's item names
/// come from the wiki.
pub fn parse_item_names(items_json: &str, en_json: Option<&str>, ja_json: &str) -> Result<Vec<(String, String)>> {
    let v: Value = serde_json::from_str(items_json)?;
    let items = v.pointer("/data/items").and_then(Value::as_object).ok_or_else(|| anyhow!("unexpected items JSON (no data.items)"))?;
    let en = dict(en_json);
    let ja = dict(Some(ja_json));
    let mut out: HashMap<String, String> = HashMap::new();
    for it in items.values() {
        let key = it["name"].as_str().unwrap_or("");
        let Some(name_ja) = ja.get(key).filter(|s| !s.is_empty()) else { continue };
        let name_en = en.get(key).cloned().unwrap_or_default();
        if *name_ja == name_en {
            continue;
        }
        if let Some(title) = it["wikiLink"].as_str().and_then(wiki_title) {
            if title != *name_ja {
                out.entry(title).or_insert_with(|| name_ja.clone());
            }
        }
        if !name_en.is_empty() {
            out.entry(name_en).or_insert_with(|| name_ja.clone());
        }
    }
    let mut v: Vec<_> = out.into_iter().collect();
    v.sort();
    Ok(v)
}
