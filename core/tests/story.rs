use tarkov_core::parsers::story::{parse_chapter, parse_story_index};

fn fx(name: &str) -> String {
    std::fs::read_to_string(format!("{}/tests/fixtures/{}.txt", env!("CARGO_MANIFEST_DIR"), name)).unwrap()
}

#[test]
fn story_index_lists_chapters_in_page_order() {
    let v = parse_story_index(&fx("page_Story_chapters"));
    assert_eq!(v.len(), 10);
    assert_eq!(v[0], "Accidental Witness");
    assert!(v.contains(&"The Labyrinth (story chapter)".to_string()));
    assert!(v.contains(&"Tour".to_string()));
}

#[test]
fn tour_chapter() {
    let c = parse_chapter("Tour", &fx("page_Tour"));
    assert_eq!(c.id, "tour");
    assert_eq!(c.icon.as_deref(), Some("Tour Icon.png"));
    assert!(c.description.contains("Ground Zero"));
    assert!(c.requirements[0].contains("automatically"));
    let objs: Vec<_> = c.steps.iter().filter(|s| s.kind == "objective").collect();
    assert_eq!(objs[0].text, "Escape Ground Zero");
    assert_eq!(objs[0].maps, vec!["Ground Zero"]);
    // nested optional step
    let opt = objs.iter().find(|s| s.text.starts_with("Collect the required 250,000")).unwrap();
    assert!(opt.optional && opt.depth == 1);
    // repeated lines get distinct keys
    let talk: Vec<_> = objs.iter().filter(|s| s.text == "Talk to Skier").map(|s| s.key.as_str()).collect();
    assert_eq!(talk, vec!["talk-to-skier", "talk-to-skier~2"]);
    assert!(c.guide.iter().any(|g| g.title.contains("Terminal")));
    assert!(c.guide.iter().all(|g| !g.text.contains("gallery") && !g.text.contains("{|")));
}

#[test]
fn ticket_branches_conditions_and_endings() {
    let c = parse_chapter("The Ticket", &fx("page_The_Ticket"));
    let branches: Vec<_> = c.steps.iter().filter(|s| s.kind == "branch").collect();
    assert!(branches.len() >= 3);
    assert_eq!(branches[0].endings, vec!["Savior", "Debtor", "Fallen"]);
    assert!(branches[0].text.starts_with("If you accept Mr. Kerman's offer"));
    assert!(c.steps.iter().any(|s| s.kind == "condition" && s.text.starts_with("If the Armored case was given to Prapor")));
    assert!(c.steps.iter().any(|s| s.kind == "note" && s.text.contains("PvE mode")));
    assert!(c.steps.iter().any(|s| s.kind == "objective" && s.depth == 2));
    // every objective key is unique
    let mut keys: Vec<_> = c.steps.iter().filter(|s| s.kind == "objective").map(|s| s.key.clone()).collect();
    let n = keys.len();
    keys.sort();
    keys.dedup();
    assert_eq!(keys.len(), n);
}
