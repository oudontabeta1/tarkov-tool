//! Story chapters (`Story chapters` index page + one page per chapter, e.g. "Tour").
//!
//! A chapter page has `{{Infobox quest}}` (icon / banner), Description (a quote), Requirements
//! (how the chapter starts), Objectives (nested bullets with optional steps, `'''If …'''`
//! condition lines and `===If you … ===` ending branches), Guide sections and sometimes Rewards.
use crate::parsers::quest::MAPS;
use crate::wikitext::*;
use once_cell::sync::Lazy;
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

macro_rules! re {
    ($p:expr) => {{
        static R: Lazy<Regex> = Lazy::new(|| Regex::new($p).unwrap());
        &*R
    }};
}

/// One line of a chapter's objective list.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct StoryStep {
    /// "objective" (has a check), "branch" (`===If you accept …===`, an ending route),
    /// "condition" (`'''If …'''`, applies to the objectives below it) or "note" (`:` lines)
    pub kind: String,
    /// progress key of an objective (stable while the text stays the same), "" for other kinds
    pub key: String,
    /// 0 = top level, 1 = `**`, 2 = `***`
    pub depth: u8,
    pub optional: bool,
    pub text: String,
    /// endings a branch leads to ("Savior", "Debtor", …)
    pub endings: Vec<String>,
    pub maps: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct GuideSection {
    pub title: String,
    pub text: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct StoryChapter {
    pub id: String,
    /// shown title ("The Labyrinth")
    pub title: String,
    /// wiki page title ("The Labyrinth (story chapter)")
    pub page: String,
    pub icon: Option<String>,
    pub banner: Option<String>,
    pub description: String,
    /// how the chapter is started (plain text, one entry per line / bullet)
    pub requirements: Vec<String>,
    pub steps: Vec<StoryStep>,
    pub guide: Vec<GuideSection>,
    pub rewards: Vec<String>,
}

/// Chapter titles from the `Story chapters` table, in page order.
pub fn parse_story_index(text: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for row in table_rows(text) {
        if let Some(t) = row.get(1).and_then(|c| links(c).into_iter().next()) {
            if !out.contains(&t) {
                out.push(t);
            }
        }
    }
    out
}

/// Drop galleries, `<li>` wrappers, tables and comments: they hold pictures, not text.
fn strip_media(s: &str) -> String {
    let s = re!(r"(?s)<gallery[^>]*>.*?</gallery>").replace_all(s, "");
    let s = re!(r"(?s)<!--.*?-->").replace_all(&s, "");
    let s = re!(r"(?s)\{\|.*?\n\|\}").replace_all(&s, "");
    let s = re!(r"</?li[^>]*>").replace_all(&s, "");
    s.to_string()
}

/// Wikitext to plain lines: bullets become "・", empty lines are dropped.
fn plain_lines(s: &str) -> Vec<String> {
    strip_media(s)
        .lines()
        .filter_map(|l| {
            let l = l.trim();
            if let Some(c) = re!(r"^=+\s*(.*?)\s*=+$").captures(l) {
                let h = clean(&c[1]);
                return (!h.is_empty()).then(|| format!("■ {h}"));
            }
            let bullet = l.starts_with('*');
            let t = clean(l.trim_start_matches(['*', ':', ' ']));
            let t = re!(r"\{\{[^{}]*\}\}").replace_all(&t, "").trim().to_string();
            if t.is_empty() || t == "----" {
                None
            } else {
                Some(if bullet { format!("・{t}") } else { t })
            }
        })
        .collect()
}

/// "Savior ending" icons in a branch heading -> ["Savior", …]
fn endings_of(raw: &str) -> Vec<String> {
    re!(r"\[\[File:[^\]|]*\|\s*([A-Za-z]+) ending")
        .captures_iter(raw)
        .map(|c| c[1].to_string())
        .collect()
}

fn maps_of(raw: &str) -> Vec<String> {
    let mut v: Vec<String> = Vec::new();
    for l in links(raw) {
        if MAPS.contains(&l.as_str()) && !v.contains(&l) {
            v.push(l);
        }
    }
    v
}

/// Objectives section -> steps. Objective keys are a slug of the text, with "~2", "~3" … for
/// repeated lines ("Talk to Mr. Kerman"), so a wiki edit elsewhere does not move saved progress.
pub fn parse_steps(section: &str) -> Vec<StoryStep> {
    let mut steps = Vec::new();
    let mut seen: HashMap<String, u32> = HashMap::new();
    for line in section.lines() {
        let l = line.trim();
        if l.is_empty() || l.starts_with("<hr") || l == "----" {
            continue;
        }
        if let Some(c) = re!(r"^(\*+)\s*(.*)$").captures(l) {
            let depth = (c[1].len() - 1).min(3) as u8;
            let mut raw = c[2].trim();
            let mut optional = false;
            if let Some(m) = re!(r"^\((?:'')?Optional(?:'')?\)\s*").find(raw) {
                optional = true;
                raw = &raw[m.end()..];
            }
            let text = re!(r"\s{2,}").replace_all(&clean(raw), " ").to_string();
            if text.is_empty() {
                continue;
            }
            let base = slug(&text).chars().take(60).collect::<String>();
            let n = seen.entry(base.clone()).or_insert(0);
            *n += 1;
            let key = if *n == 1 { base } else { format!("{base}~{n}") };
            steps.push(StoryStep { kind: "objective".into(), key, depth, optional, text, maps: maps_of(raw), ..Default::default() });
        } else if let Some(c) = re!(r"^===+\s*(.*?)\s*===+$").captures(l) {
            steps.push(StoryStep { kind: "branch".into(), text: clean(&c[1]), endings: endings_of(&c[1]), ..Default::default() });
        } else if let Some(rest) = l.strip_prefix(':') {
            let text = clean(rest);
            if !text.is_empty() {
                steps.push(StoryStep { kind: "note".into(), text, ..Default::default() });
            }
        } else {
            let text = clean(l);
            if !text.is_empty() {
                steps.push(StoryStep { kind: "condition".into(), text, ..Default::default() });
            }
        }
    }
    steps
}

/// Guide sections ("Guide", "Chapter Guide", "Terminal Guide"): one entry per `===` heading.
fn parse_guide(body: &str, top: &str) -> Vec<GuideSection> {
    let re = re!(r"(?m)^===+\s*(.*?)\s*===+[ \t]*$");
    let mut out = Vec::new();
    let mut push = |title: String, text: &str| {
        let lines = plain_lines(text);
        if !lines.is_empty() {
            out.push(GuideSection { title, text: lines.join("\n") });
        }
    };
    let heads: Vec<_> = re.captures_iter(body).collect();
    let first = heads.first().map(|c| c.get(0).unwrap().start()).unwrap_or(body.len());
    push(top.to_string(), &body[..first]);
    for (i, c) in heads.iter().enumerate() {
        let start = c.get(0).unwrap().end();
        let end = heads.get(i + 1).map(|n| n.get(0).unwrap().start()).unwrap_or(body.len());
        push(clean(&c[1]), &body[start..end]);
    }
    out
}

pub fn parse_chapter(title: &str, text: &str) -> StoryChapter {
    let ib = infobox(text, "Infobox quest");
    let get = |k: &str| ib.get(k).map(String::as_str).unwrap_or("");
    let secs = sections(text);
    let description = {
        let d = section(&secs, "Description");
        let q = re!(r"(?s)\{\{\s*quote\s*\|(.*?)\}\}").captures(d).map(|c| c[1].to_string()).unwrap_or_else(|| d.to_string());
        plain_lines(&q).join("\n")
    };
    let mut guide = Vec::new();
    for (name, body) in &secs {
        if name.to_lowercase().contains("guide") {
            guide.extend(parse_guide(body, name));
        }
    }
    StoryChapter {
        id: slug(title),
        title: title.trim_end_matches(" (story chapter)").to_string(),
        page: title.to_string(),
        icon: plain_file(get("icon")),
        banner: plain_file(get("image")),
        description,
        requirements: plain_lines(section(&secs, "Requirements")),
        steps: parse_steps(section(&secs, "Objectives")),
        guide,
        rewards: plain_lines(section(&secs, "Rewards")),
    }
}
