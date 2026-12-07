use tarkov_core::itemdb::{build_item_db, ja_names, update_prices, ItemDb, ItemSources};

const ITEMS: &str = r#"{"data":{"fleaMarket":{"minPlayerLevel":15},"items":{
  "a":{"id":"a","name":"a Name","shortName":"a Short","wikiLink":"https://escapefromtarkov.fandom.com/wiki/Salewa_first_aid_kit",
       "iconLink":"https://assets.tarkov.dev/a-icon.webp","types":["meds"],"minLevelForFlea":0,"avg24hPrice":36000,"lastLowPrice":31000,"basePrice":15000,
       "low24hPrice":29000,"high24hPrice":45000,"changeLast48hPercent":-2.5,"lastOfferCount":120,"updated":"2026-12-07T01:18:07.000Z","width":2,"height":1,
       "buyFromTrader":[{"trader":"tTher","price":37126,"priceRUB":37126,"currency":"RUB","minTraderLevel":1,"taskUnlock":"q1","buyLimit":5}],
       "sellToTrader":[{"trader":"tPrap","priceRUB":6000},{"trader":"tTher","priceRUB":7700}]},
  "b":{"id":"b","name":"b Name","shortName":"b Short","wikiLink":"https://escapefromtarkov.fandom.com/wiki/5.45x39mm_BS_gs","types":["ammo","noFlea"],"minLevelForFlea":0},
  "c":{"id":"c","name":"c Name","shortName":"c Short","wikiLink":"https://escapefromtarkov.fandom.com/wiki/Health_Resort_west_wing_room_301_key","types":["keys"],"minLevelForFlea":25}
}}}"#;
const ITEMS_EN: &str = r#"{"data":{"a Name":"Salewa first aid kit","a Short":"Salewa","b Name":"5.45x39mm BS gs","b Short":"BS","c Name":"Health Resort west wing room 301 key","c Short":"W301"}}"#;
const ITEMS_JA: &str = r#"{"data":{"a Name":"Salewa 救急キット","b Name":"5.45x39mm BS gs","c Name":"保養所 西棟301号室の鍵"}}"#;
const TRADERS: &str = r#"{"data":{"tTher":{"id":"tTher","name":"tTher Nickname","normalizedName":"therapist","levels":[{"level":1,"requiredPlayerLevel":0,"requiredReputation":0,"requiredCommerce":0},{"level":2,"requiredPlayerLevel":13,"requiredReputation":0.15,"requiredCommerce":600000}]},
  "tPrap":{"id":"tPrap","name":"tPrap Nickname","normalizedName":"prapor","levels":[]}}}"#;
const TRADERS_EN: &str = r#"{"data":{"tTher Nickname":"Therapist","tPrap Nickname":"Prapor"}}"#;
const TASKS: &str = r#"{"data":{"tasks":{
  "q1":{"id":"q1","name":"q1 name","objectives":[{"type":"giveItem","count":3,"foundInRaid":true,"items":["a"]}]},
  "q2":{"id":"q2","name":"q2 name","objectives":[{"type":"giveItem","count":4,"foundInRaid":true,"items":["a","c"]},{"type":"findItem","count":4,"items":["a"]}]}
}}}"#;
const TASKS_EN: &str = r#"{"data":{"q1 name":"Shortage","q2 name":"First Aid"}}"#;
const BARTERS: &str = r#"{"data":[
  {"trader":"tTher","minTraderLevel":1,"taskUnlock":null,"buyLimit":2,"requiredItems":[{"item":"c","count":2}],"offeredItem":{"item":"a","count":1}},
  {"trader":"tTher","minTraderLevel":1,"taskUnlock":null,"buyLimit":2,"requiredItems":[{"item":"c","count":2}],"offeredItem":{"item":"a","count":1}}
]}"#;
const CRAFTS: &str = r#"{"data":[{"station":"s1","level":1,"duration":2350,"requiredItems":[{"item":"c","count":2},{"item":"b","count":1,"attributes":{"tool":true}}],"productItem":{"item":"a","count":1}}]}"#;
const HIDEOUT: &str = r#"{"data":{"s1":{"id":"s1","name":"area_7","normalizedName":"medstation"}}}"#;
const HIDEOUT_EN: &str = r#"{"data":{"area_7":"Medstation"}}"#;
const HIDEOUT_JA: &str = r#"{"data":{"area_7":"医療ステーション"}}"#;

fn sources() -> ItemSources<'static> {
    ItemSources {
        items: ITEMS,
        items_en: ITEMS_EN,
        items_ja: Some(ITEMS_JA),
        barters: Some(BARTERS),
        crafts: Some(CRAFTS),
        hideout: Some(HIDEOUT),
        hideout_en: Some(HIDEOUT_EN),
        hideout_ja: Some(HIDEOUT_JA),
        traders: Some(TRADERS),
        traders_en: Some(TRADERS_EN),
        tasks: Some(TASKS),
        tasks_en: Some(TASKS_EN),
    }
}

#[test]
fn item_offers_barters_crafts_and_tasks() {
    let db = build_item_db(&sources()).unwrap();
    assert_eq!(db.flea_level, 15);
    assert_eq!(db.items.len(), 3);
    let a = db.items.iter().find(|i| i.id == "a").unwrap();
    assert_eq!((a.name.as_str(), a.name_ja.as_str(), a.short.as_str()), ("Salewa first aid kit", "Salewa 救急キット", "Salewa"));
    assert_eq!(a.flea_level, Some(15), "no own requirement: the flea market level");
    assert_eq!((a.avg24h, a.last_low), (Some(36000), Some(31000)));
    let buy = &a.buy[0];
    assert_eq!((buy.trader.as_str(), buy.level, buy.price, buy.task.as_deref(), buy.limit), ("Therapist", 1, 37126, Some("Shortage"), 5));
    assert_eq!(a.sell.as_ref().map(|s| (s.trader.as_str(), s.price_rub)), Some(("Therapist", 7700)), "the best paying trader");
    assert_eq!(a.barters.len(), 1, "identical barters are listed once");
    assert_eq!((a.barters[0].give[0].id.as_str(), a.barters[0].give[0].count), ("c", 2));
    let craft = &a.crafts[0];
    assert_eq!((craft.station.as_str(), craft.station_ja.as_str(), craft.level, craft.duration), ("Medstation", "医療ステーション", 1, 2350));
    assert_eq!(craft.tools, vec!["b"], "tools are not used up");
    assert_eq!(craft.give.len(), 1);
    let tasks: Vec<_> = a.tasks.iter().map(|t| (t.task.as_str(), t.count, t.fir, t.any)).collect();
    assert_eq!(tasks.len(), 2, "find objectives are not listed (the hand-over is)");
    assert!(tasks.contains(&("Shortage", 3, true, false)));
    assert!(tasks.contains(&("First Aid", 4, true, true)));

    assert_eq!((a.low24h, a.high24h, a.change48h, a.offers), (Some(29000), Some(45000), Some(-2.5), Some(120)));
    assert_eq!((a.price_updated.as_str(), a.slots), ("2026-12-07T01:18:07.000Z", 2));

    let b = db.items.iter().find(|i| i.id == "b").unwrap();
    assert_eq!(b.flea_level, None, "noFlea items cannot be bought on the flea market");
    assert_eq!((b.avg24h, b.change48h, b.slots), (None, None, 1), "no price: no change either; size defaults to 1×1");
    assert!(!b.types.contains(&"noFlea".to_string()));
    let c = db.items.iter().find(|i| i.id == "c").unwrap();
    assert_eq!(c.flea_level, Some(25), "own requirement above the flea market level");

    let ther = db.traders.iter().find(|t| t.name == "Therapist").unwrap();
    assert_eq!((ther.levels[1].player_level, ther.levels[1].commerce), (13, 600000));
}

#[test]
fn japanese_item_names() {
    let db = build_item_db(&sources()).unwrap();
    // names that are the same in both languages are left out
    assert_eq!(
        ja_names(&db),
        vec![
            ("Health Resort west wing room 301 key".to_string(), "保養所 西棟301号室の鍵".to_string()),
            ("Salewa first aid kit".to_string(), "Salewa 救急キット".to_string()),
        ]
    );
}

#[test]
fn refreshing_prices_changes_only_the_flea_market_numbers() {
    let mut db = build_item_db(&sources()).unwrap();
    let before = db.clone();
    let fresh = r#"{"data":{"items":{
      "a":{"id":"a","avg24hPrice":40000,"lastLowPrice":38000,"low24hPrice":37000,"high24hPrice":50000,"changeLast48hPercent":11.1,"lastOfferCount":80,"updated":"2026-12-07T05:00:00.000Z","width":2,"height":1,
           "buyFromTrader":[{"trader":"tTher","price":1,"priceRUB":1,"currency":"RUB","minTraderLevel":4}]},
      "zzz":{"id":"zzz","avg24hPrice":5}
    }}}"#;
    assert_eq!(update_prices(&mut db, fresh).unwrap(), 1, "unknown ids are ignored, missing ones kept");
    let a = db.items.iter().find(|i| i.id == "a").unwrap();
    let old = before.items.iter().find(|i| i.id == "a").unwrap();
    assert_eq!((a.avg24h, a.last_low, a.high24h, a.change48h, a.offers), (Some(40000), Some(38000), Some(50000), Some(11.1), Some(80)));
    assert_eq!(a.price_updated, "2026-12-07T05:00:00.000Z");
    assert_eq!((&a.buy, &a.barters, &a.crafts, &a.tasks, &a.sell), (&old.buy, &old.barters, &old.crafts, &old.tasks, &old.sell));
    let c = db.items.iter().find(|i| i.id == "c").unwrap();
    assert_eq!(c, before.items.iter().find(|i| i.id == "c").unwrap(), "items not in the new file stay as they were");
    assert!(update_prices(&mut db, r#"{"data":{}}"#).is_err());
}

#[test]
fn item_db_saved_before_the_price_fields_still_loads() {
    let old = r#"{"items":[{"id":"a","name":"A","short":"A","icon":"","types":[],"flea_level":15,"avg24h":100,"last_low":90,"base_price":5,"sell":null}],"traders":[],"flea_level":15}"#;
    let db: ItemDb = serde_json::from_str(old).unwrap();
    let a = &db.items[0];
    assert_eq!((a.avg24h, a.low24h, a.change48h, a.slots, db.prices_at), (Some(100), None, None, 0, 0));
}
