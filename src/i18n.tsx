import { createContext, useContext } from "react";
import type { Profile, Status } from "./types";

/**
 * UI language. Strings are written in place as `tr("日本語", "English")`, so both versions sit
 * next to each other. Proper nouns (task / trader / map names) stay in English in both languages,
 * as in the Japanese game client.
 */
export type Lang = "ja" | "en";

const LANG_KEY = "lang";
export function loadLang(): Lang {
  return localStorage.getItem(LANG_KEY) === "en" ? "en" : "ja";
}
export function saveLang(l: Lang) {
  localStorage.setItem(LANG_KEY, l);
}

export interface I18n {
  lang: Lang;
  /** pick the string for the current language */
  tr: (ja: string, en: string) => string;
  /** item name in the current language (wiki/English name -> Japanese name when known) */
  item: (name: string) => string;
}

export const makeI18n = (lang: Lang, itemJa: Record<string, string>): I18n => ({
  lang,
  tr: (ja, en) => (lang === "ja" ? ja : en),
  item: (name) => (lang === "ja" ? itemJa[name] ?? name : name),
});

export const I18nContext = createContext<I18n>(makeI18n("ja", {}));
export const useI18n = () => useContext(I18nContext);

const PROFILE: Record<Profile, [string, string]> = { pvp: ["PvP", "PvP"], pve: ["PvE", "PvE"], season: ["PvP シーズン", "PvP season"] };
export const profileLabel = (p: Profile, lang: Lang) => PROFILE[p][lang === "ja" ? 0 : 1];

const STATUS: Record<Status, [string, string]> = { todo: ["未着手", "To do"], planned: ["今やる", "Active"], done: ["完了", "Done"] };
export const statusLabel = (s: Status, lang: Lang) => STATUS[s][lang === "ja" ? 0 : 1];

const KIND: Record<string, [string, string]> = {
  kill: ["討伐", "Kill"],
  handover: ["納品", "Hand over"],
  find: ["入手", "Find"],
  extract: ["脱出", "Extract"],
  place: ["設置/マーク", "Place/Mark"],
  gunsmith: ["改造", "Gunsmith"],
  other: ["その他", "Other"],
};
export const kindLabel = (k: string, lang: Lang) => KIND[k]?.[lang === "ja" ? 0 : 1] ?? k;

/** objective types of the map points (tarkov.dev) */
const POINT_KIND: Record<string, [string, string]> = {
  visit: ["到達", "Visit"],
  mark: ["マーク", "Mark"],
  plantItem: ["アイテム設置", "Place item"],
  plantQuestItem: ["クエストアイテム設置", "Place quest item"],
  findItem: ["アイテム入手", "Find item"],
  findQuestItem: ["クエストアイテム入手", "Find quest item"],
  shoot: ["射撃・討伐", "Shoot"],
  extract: ["脱出", "Extract"],
  buildWeapon: ["武器改造", "Build weapon"],
};
export const pointKindLabel = (k: string, lang: Lang) => POINT_KIND[k]?.[lang === "ja" ? 0 : 1] ?? k;

export function dateLabel(unix: number | null, lang: Lang): string {
  if (!unix) return lang === "ja" ? "未同期" : "never";
  return new Date(unix * 1000).toLocaleString(lang === "ja" ? "ja-JP" : "en-US");
}

/** "3日前" / "3 days ago" */
export function relativeTime(unix: number | null, lang: Lang): string {
  if (!unix) return lang === "ja" ? "未同期" : "never";
  const s = Math.max(0, Date.now() / 1000 - unix);
  const [n, ja, en] =
    s < 60 ? [0, "たった今", "just now"]
    : s < 3600 ? [Math.floor(s / 60), "分前", "min ago"]
    : s < 86400 ? [Math.floor(s / 3600), "時間前", "h ago"]
    : [Math.floor(s / 86400), "日前", "d ago"];
  if (n === 0) return lang === "ja" ? ja : en;
  return lang === "ja" ? `${n}${ja}` : `${n} ${en}`;
}

/** The sync runs in Rust and reports its steps in Japanese; translate the known ones. */
const SYNC_TEXT: Record<string, string> = {
  索引: "Index",
  索引ページを取得中: "Fetching index pages",
  タスク: "Tasks",
  弾薬: "Ammo",
  トレーダー: "Traders",
  トレーダー情報を取得中: "Fetching traders",
  位置情報: "Positions",
  タスクの座標を取得中: "Fetching task positions",
  日本語名: "Japanese names",
  アイテムの日本語名を取得中: "Fetching Japanese item names",
  アイテム: "Items",
  ストーリー: "Story",
  "アイテムの入手方法・相場・日本語名を取得中": "Fetching item sources, prices and Japanese names",
  "PvE のタスクデータを取得中": "Fetching PvE task data",
  アイテムのアイコン情報を取得中: "Fetching item icons",
  アイコン: "Icons",
  アイコンのURLを取得中: "Fetching icon URLs",
  アイコン保存: "Saving icons",
  画像をダウンロード中: "Downloading images",
  完了: "Done",
  同期が完了しました: "Sync finished",
  更新の有無を確認中: "Checking for updates",
};
export function syncText(s: string, lang: Lang): string {
  if (lang === "ja") return s;
  const m = s.match(/^(\d+) 件を取得中$/);
  if (m) return `Fetching ${m[1]} pages`;
  return SYNC_TEXT[s] ?? s;
}
