use std::collections::HashSet;
use tarkov_core::gamedata::{kind_of, parse_game_objectives, parse_item_names};

const TASKS: &str = r#"{"data":{"tasks":{
 "t1":{"id":"t1","wikiLink":"https://escapefromtarkov.fandom.com/wiki/Debut","objectives":[
  {"id":"o1","description":"o1","type":"shoot","count":5,"optional":false,"maps":["5704e3c2d2720bac5b8b4567","56f40101d2720b2a4d8b45d6","5704e3c2d2720bac5b8b4567"]},
  {"id":"o2","description":"o2","type":"giveItem","count":2,"foundInRaid":true,"optional":false},
  {"id":"o3","description":"o3","type":"visit","count":1,"optional":true},
  {"id":"o4","description":"hidden","type":"globalVariable"}
 ]},
 "t2":{"id":"t2","wikiLink":"https://escapefromtarkov.fandom.com/wiki/Some_Removed_Quest","objectives":[
  {"id":"o9","description":"o9","type":"visit"}]}
}}}"#;
const EN: &str = r#"{"data":{"o1":"Eliminate Scavs","o2":"Hand over the shotguns","o3":"Visit the place","o9":"x"}}"#;
const JA: &str = r#"{"data":{"o1":"Scav をキルする","o2":"ショットガンを渡す"}}"#;

#[test]
fn objectives_with_both_languages() {
    let known: HashSet<String> = ["debut".to_string()].into();
    let m = parse_game_objectives(TASKS, Some(EN), Some(JA), Some(&known)).unwrap();
    assert_eq!(m.len(), 1, "unknown quests are skipped");
    let d = &m["debut"];
    assert_eq!(d.len(), 3, "objectives without any text are skipped");

    assert_eq!((d[0].id.as_str(), d[0].kind.as_str(), d[0].count), ("o1", "kill", Some(5)));
    assert_eq!((d[0].text_en.as_str(), d[0].text_ja.as_str()), ("Eliminate Scavs", "Scav をキルする"));
    assert_eq!(d[0].maps, vec!["Woods", "Customs"]);

    assert_eq!((d[1].kind.as_str(), d[1].count, d[1].fir), ("handover", Some(2), true));
    // count 1 = done once; no Japanese text: the UI falls back to English
    assert_eq!((d[2].count, d[2].optional, d[2].text_ja.as_str()), (None, true, ""));
}

#[test]
fn objective_kinds() {
    assert_eq!(kind_of("findQuestItem"), "find");
    assert_eq!(kind_of("plantItem"), "place");
    assert_eq!(kind_of("buildWeapon"), "gunsmith");
    assert_eq!(kind_of("traderLevel"), "other");
}

#[test]
fn japanese_item_names() {
    let items = r#"{"data":{"items":{
      "a":{"id":"a","name":"a Name","wikiLink":"https://escapefromtarkov.fandom.com/wiki/Salewa_first_aid_kit"},
      "b":{"id":"b","name":"b Name","wikiLink":"https://escapefromtarkov.fandom.com/wiki/5.45x39mm_BS_gs"},
      "c":{"id":"c","name":"c Name","wikiLink":"https://escapefromtarkov.fandom.com/wiki/Health_Resort_west_wing_room_301_key"}
    }}}"#;
    let en = r#"{"data":{"a Name":"Salewa first aid kit","b Name":"5.45x39mm BS gs","c Name":"Health Resort west wing room 301 key"}}"#;
    let ja = r#"{"data":{"a Name":"Salewa 救急キット","b Name":"5.45x39mm BS gs","c Name":"保養所 西棟301号室の鍵"}}"#;
    let rows = parse_item_names(items, Some(en), ja).unwrap();
    // names that are the same in both languages are left out
    assert_eq!(
        rows,
        vec![
            ("Health Resort west wing room 301 key".to_string(), "保養所 西棟301号室の鍵".to_string()),
            ("Salewa first aid kit".to_string(), "Salewa 救急キット".to_string()),
        ]
    );
}
