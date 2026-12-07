//! Every item of the game with where to get it (traders, barters, hideout crafts, flea market),
//! what it is worth and which tasks want it. Built from `json.tarkov.dev` at sync time and stored
//! as one JSON document per game mode.
use anyhow::{anyhow, Result};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;

/// The JSON documents the item database is made from (`<mode>/items`, `items_en`, …).
pub struct ItemSources<'a> {
    pub items: &'a str,
    pub items_en: &'a str,
    pub items_ja: Option<&'a str>,
    pub barters: Option<&'a str>,
    pub crafts: Option<&'a str>,
    pub hideout: Option<&'a str>,
    pub hideout_en: Option<&'a str>,
    pub hideout_ja: Option<&'a str>,
    pub traders: Option<&'a str>,
    pub traders_en: Option<&'a str>,
    pub tasks: Option<&'a str>,
    pub tasks_en: Option<&'a str>,
}

fn is_zero(n: &u32) -> bool {
    *n == 0
}

/// An item and an amount (barter / craft ingredients).
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct ItemCount {
    pub id: String,
    pub count: u32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct TraderBuy {
    pub trader: String,
    /// loyalty level needed
    pub level: u32,
    pub price: i64,
    /// RUB / USD / EUR
    pub currency: String,
    pub price_rub: i64,
    /// English name of the task that unlocks the offer
    #[serde(skip_serializing_if = "Option::is_none")]
    pub task: Option<String>,
    /// per-restock purchase limit (0 = none given)
    #[serde(skip_serializing_if = "is_zero")]
    pub limit: u32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct TraderSell {
    pub trader: String,
    pub price_rub: i64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Barter {
    pub trader: String,
    pub level: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub task: Option<String>,
    pub give: Vec<ItemCount>,
    /// how many of the item the barter yields
    pub count: u32,
    #[serde(skip_serializing_if = "is_zero")]
    pub limit: u32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Craft {
    pub station: String,
    pub station_ja: String,
    pub level: u32,
    /// seconds
    pub duration: i64,
    pub give: Vec<ItemCount>,
    /// needed but not used up
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub tools: Vec<String>,
    pub count: u32,
}

/// A task that asks for the item.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct TaskUse {
    /// English task name
    pub task: String,
    pub count: u32,
    pub fir: bool,
    /// "give" (hand over) or "plant"
    pub kind: String,
    /// the objective accepts any of several items (a category); this item is one of them
    pub any: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct ItemInfo {
    pub id: String,
    pub name: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub name_ja: String,
    pub short: String,
    pub icon: String,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub wiki: String,
    /// tarkov.dev item types (gun, ammo, keys, meds, …; "noFlea" is turned into `flea_level`)
    pub types: Vec<String>,
    /// player level needed to buy it on the flea market; `None` = cannot be bought there
    pub flea_level: Option<u32>,
    pub avg24h: Option<i64>,
    /// lowest current offer at the last scan
    pub last_low: Option<i64>,
    /// lowest / highest offer of the last 24 hours
    pub low24h: Option<i64>,
    pub high24h: Option<i64>,
    /// price change over the last 48 hours, in percent
    pub change48h: Option<f64>,
    /// number of offers at the last scan
    pub offers: Option<i64>,
    /// when tarkov.dev last updated the price (ISO 8601)
    #[serde(skip_serializing_if = "String::is_empty")]
    pub price_updated: String,
    /// inventory cells (width × height); 0 in data saved before this field existed
    pub slots: u32,
    pub base_price: i64,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub buy: Vec<TraderBuy>,
    /// the trader that pays the most
    pub sell: Option<TraderSell>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub barters: Vec<Barter>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub crafts: Vec<Craft>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub tasks: Vec<TaskUse>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct TraderLevel {
    pub level: u32,
    pub player_level: u32,
    pub reputation: f64,
    /// roubles spent with the trader
    pub commerce: i64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct TraderInfo {
    pub name: String,
    pub levels: Vec<TraderLevel>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct ItemDb {
    pub items: Vec<ItemInfo>,
    pub traders: Vec<TraderInfo>,
    /// level the flea market opens at (items with no own requirement)
    pub flea_level: u32,
    /// when the prices were downloaded (Unix seconds)
    pub prices_at: i64,
}

/// The flea market numbers of one item: read at sync time and again by "refresh prices".
struct FleaPrices {
    avg24h: Option<i64>,
    last_low: Option<i64>,
    low24h: Option<i64>,
    high24h: Option<i64>,
    change48h: Option<f64>,
    offers: Option<i64>,
    updated: String,
    slots: u32,
}

fn flea_prices(it: &Value) -> FleaPrices {
    let price = |k: &str| it[k].as_i64().filter(|&p| p > 0);
    let avg24h = price("avg24hPrice");
    let size = |k: &str| it[k].as_u64().unwrap_or(1).max(1) as u32;
    FleaPrices {
        avg24h,
        last_low: price("lastLowPrice"),
        low24h: price("low24hPrice"),
        high24h: price("high24hPrice"),
        // without a price the change is a meaningless 0
        change48h: avg24h.and(it["changeLast48hPercent"].as_f64()),
        offers: it["lastOfferCount"].as_i64(),
        updated: it["updated"].as_str().unwrap_or("").to_string(),
        slots: size("width") * size("height"),
    }
}

impl FleaPrices {
    fn apply(self, i: &mut ItemInfo) {
        i.avg24h = self.avg24h;
        i.last_low = self.last_low;
        i.low24h = self.low24h;
        i.high24h = self.high24h;
        i.change48h = self.change48h;
        i.offers = self.offers;
        i.price_updated = self.updated;
        i.slots = self.slots;
    }
}

/// Put fresh flea market prices (`<mode>/items`) into a saved item database. Trader offers,
/// barters and crafts are left as they are. Returns how many items were updated.
pub fn update_prices(db: &mut ItemDb, items_json: &str) -> Result<usize> {
    let root: Value = serde_json::from_str(items_json)?;
    let items = root.pointer("/data/items").and_then(Value::as_object).ok_or_else(|| anyhow!("unexpected items JSON (no data.items)"))?;
    let mut n = 0;
    for it in &mut db.items {
        if let Some(v) = items.get(&it.id) {
            flea_prices(v).apply(it);
            n += 1;
        }
    }
    Ok(n)
}

fn dict(json: Option<&str>) -> HashMap<String, String> {
    json.and_then(|j| serde_json::from_str::<Value>(j).ok())
        .and_then(|v| {
            v.get("data")?.as_object().map(|m| m.iter().filter_map(|(k, v)| Some((k.clone(), v.as_str()?.to_string()))).collect())
        })
        .unwrap_or_default()
}

/// `{"data": …}` -> the inner value (lists and maps both appear)
fn data(json: Option<&str>) -> Value {
    json.and_then(|j| serde_json::from_str::<Value>(j).ok()).map(|v| v.get("data").cloned().unwrap_or(v)).unwrap_or(Value::Null)
}

/// values of a JSON map, or the elements of a list
fn values(v: &Value) -> Vec<&Value> {
    match v {
        Value::Object(m) => m.values().collect(),
        Value::Array(a) => a.iter().collect(),
        _ => Vec::new(),
    }
}

fn u32_of(v: &Value) -> u32 {
    v.as_u64().unwrap_or(0) as u32
}

fn counts(list: &Value) -> Vec<ItemCount> {
    list.as_array()
        .into_iter()
        .flatten()
        .filter_map(|r| Some(ItemCount { id: r["item"].as_str()?.to_string(), count: u32_of(&r["count"]).max(1) }))
        .collect()
}

/// English item name -> Japanese name (items whose Japanese name differs), keyed both by the wiki
/// page title and by the English in-game name, since the app's other item names come from the wiki.
pub fn ja_names(db: &ItemDb) -> Vec<(String, String)> {
    let mut out: HashMap<String, String> = HashMap::new();
    for it in db.items.iter().filter(|i| !i.name_ja.is_empty()) {
        if let Some(title) = crate::gamedata::wiki_title(&it.wiki) {
            if title != it.name_ja {
                out.entry(title).or_insert_with(|| it.name_ja.clone());
            }
        }
        out.entry(it.name.clone()).or_insert_with(|| it.name_ja.clone());
    }
    let mut v: Vec<_> = out.into_iter().collect();
    v.sort();
    v
}

/// tarkov.dev lists some barters / objectives twice: keep the first of identical entries
fn dedup<T: PartialEq>(v: &mut Vec<T>) {
    let mut out: Vec<T> = Vec::with_capacity(v.len());
    for x in v.drain(..) {
        if !out.contains(&x) {
            out.push(x);
        }
    }
    *v = out;
}

pub fn build_item_db(src: &ItemSources) -> Result<ItemDb> {
    let root: Value = serde_json::from_str(src.items)?;
    let items = root.pointer("/data/items").and_then(Value::as_object).ok_or_else(|| anyhow!("unexpected items JSON (no data.items)"))?;
    let en = dict(Some(src.items_en));
    let ja = dict(src.items_ja);
    let flea_level = root.pointer("/data/fleaMarket/minPlayerLevel").and_then(Value::as_u64).unwrap_or(15) as u32;

    // traders: id -> English name, and their loyalty levels
    let traders_en = dict(src.traders_en);
    let mut trader_name: HashMap<String, String> = HashMap::new();
    let mut traders = Vec::new();
    for t in values(&data(src.traders)) {
        let Some(id) = t["id"].as_str() else { continue };
        let key = t["name"].as_str().unwrap_or("");
        let name = traders_en.get(key).cloned().unwrap_or_else(|| t["normalizedName"].as_str().unwrap_or(id).to_string());
        let levels = t["levels"]
            .as_array()
            .into_iter()
            .flatten()
            .map(|l| TraderLevel {
                level: u32_of(&l["level"]),
                player_level: u32_of(&l["requiredPlayerLevel"]),
                reputation: l["requiredReputation"].as_f64().unwrap_or(0.0),
                commerce: l["requiredCommerce"].as_i64().unwrap_or(0),
            })
            .collect();
        trader_name.insert(id.to_string(), name.clone());
        traders.push(TraderInfo { name, levels });
    }
    let trader = |id: &Value| -> String {
        let id = id.as_str().unwrap_or("");
        trader_name.get(id).cloned().unwrap_or_else(|| id.to_string())
    };

    // tasks: id -> English name; and item id -> tasks that want it
    let tasks_en = dict(src.tasks_en);
    let tasks = data(src.tasks);
    let task_list = tasks.get("tasks").map(values).unwrap_or_default();
    let task_name: HashMap<String, String> = task_list
        .iter()
        .filter_map(|t| {
            let id = t["id"].as_str()?;
            let key = t["name"].as_str()?;
            Some((id.to_string(), tasks_en.get(key).cloned().unwrap_or_else(|| key.to_string())))
        })
        .collect();
    let task_of = |v: &Value| v.as_str().and_then(|id| task_name.get(id).cloned());
    let mut uses: HashMap<String, Vec<TaskUse>> = HashMap::new();
    for t in &task_list {
        let Some(name) = t["id"].as_str().and_then(|id| task_name.get(id)) else { continue };
        for o in t["objectives"].as_array().into_iter().flatten() {
            let kind = match o["type"].as_str() {
                Some("giveItem") => "give",
                Some("plantItem") => "plant",
                _ => continue,
            };
            let ids: Vec<&str> = o["items"].as_array().into_iter().flatten().filter_map(Value::as_str).collect();
            for id in &ids {
                uses.entry(id.to_string()).or_default().push(TaskUse {
                    task: name.clone(),
                    count: u32_of(&o["count"]).max(1),
                    fir: o["foundInRaid"].as_bool().unwrap_or(false),
                    kind: kind.into(),
                    any: ids.len() > 1,
                });
            }
        }
    }

    // barters by the item they give
    let mut barters: HashMap<String, Vec<Barter>> = HashMap::new();
    for b in values(&data(src.barters)) {
        let Some(id) = b.pointer("/offeredItem/item").and_then(Value::as_str) else { continue };
        barters.entry(id.to_string()).or_default().push(Barter {
            trader: trader(&b["trader"]),
            level: u32_of(&b["minTraderLevel"]),
            task: task_of(&b["taskUnlock"]),
            give: counts(&b["requiredItems"]),
            count: u32_of(&b.pointer("/offeredItem/count").cloned().unwrap_or(Value::Null)).max(1),
            limit: u32_of(&b["buyLimit"]),
        });
    }

    // crafts by product, with hideout station names
    let (h_en, h_ja) = (dict(src.hideout_en), dict(src.hideout_ja));
    let mut station: HashMap<String, (String, String)> = HashMap::new();
    for s in values(&data(src.hideout)) {
        let (Some(id), Some(key)) = (s["id"].as_str(), s["name"].as_str()) else { continue };
        let name_en = h_en.get(key).cloned().unwrap_or_else(|| s["normalizedName"].as_str().unwrap_or(id).to_string());
        let name_ja = h_ja.get(key).cloned().unwrap_or_default();
        station.insert(id.to_string(), (name_en, name_ja));
    }
    let mut crafts: HashMap<String, Vec<Craft>> = HashMap::new();
    for c in values(&data(src.crafts)) {
        let Some(id) = c.pointer("/productItem/item").and_then(Value::as_str) else { continue };
        let (station_en, station_ja) = station.get(c["station"].as_str().unwrap_or("")).cloned().unwrap_or_default();
        let mut give = Vec::new();
        let mut tools = Vec::new();
        for r in c["requiredItems"].as_array().into_iter().flatten() {
            let Some(item) = r["item"].as_str() else { continue };
            if r.pointer("/attributes/tool").and_then(Value::as_bool) == Some(true) {
                tools.push(item.to_string());
            } else {
                give.push(ItemCount { id: item.to_string(), count: u32_of(&r["count"]).max(1) });
            }
        }
        crafts.entry(id.to_string()).or_default().push(Craft {
            station: station_en,
            station_ja,
            level: u32_of(&c["level"]),
            duration: c["duration"].as_i64().unwrap_or(0),
            give,
            tools,
            count: u32_of(&c.pointer("/productItem/count").cloned().unwrap_or(Value::Null)).max(1),
        });
    }

    let mut out = Vec::with_capacity(items.len());
    for (id, it) in items {
        let key = it["name"].as_str().unwrap_or("");
        let name = en.get(key).cloned().unwrap_or_default();
        if name.is_empty() {
            continue;
        }
        let name_ja = ja.get(key).filter(|j| **j != name).cloned().unwrap_or_default();
        let short_key = it["shortName"].as_str().unwrap_or("");
        let types: Vec<String> = it["types"].as_array().into_iter().flatten().filter_map(Value::as_str).map(String::from).collect();
        let no_flea = types.iter().any(|t| t == "noFlea");
        let own = u32_of(&it["minLevelForFlea"]);
        let buy = it["buyFromTrader"]
            .as_array()
            .into_iter()
            .flatten()
            .map(|b| TraderBuy {
                trader: trader(&b["trader"]),
                level: u32_of(&b["minTraderLevel"]),
                price: b["price"].as_i64().unwrap_or(0),
                currency: b["currency"].as_str().unwrap_or("RUB").to_string(),
                price_rub: b["priceRUB"].as_i64().unwrap_or(0),
                task: task_of(&b["taskUnlock"]),
                limit: u32_of(&b["buyLimit"]),
            })
            .collect();
        let sell = it["sellToTrader"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|s| Some(TraderSell { trader: trader(&s["trader"]), price_rub: s["priceRUB"].as_i64()? }))
            .max_by_key(|s| s.price_rub);
        let mut info = ItemInfo {
            id: id.clone(),
            name_ja,
            short: en.get(short_key).cloned().unwrap_or_default(),
            icon: it["iconLink"].as_str().unwrap_or("").to_string(),
            wiki: it["wikiLink"].as_str().unwrap_or("").to_string(),
            types: types.into_iter().filter(|t| t != "noFlea").collect(),
            flea_level: (!no_flea).then(|| own.max(flea_level)),
            base_price: it["basePrice"].as_i64().unwrap_or(0),
            buy,
            sell,
            barters: barters.remove(id).unwrap_or_default(),
            crafts: crafts.remove(id).unwrap_or_default(),
            tasks: uses.remove(id).unwrap_or_default(),
            name,
            ..Default::default()
        };
        flea_prices(it).apply(&mut info);
        out.push(info);
    }
    for it in &mut out {
        dedup(&mut it.barters);
        dedup(&mut it.crafts);
        dedup(&mut it.tasks);
    }
    out.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(ItemDb { items: out, traders, flea_level, prices_at: 0 })
}
