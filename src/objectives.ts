import { useContext, useMemo } from "react";
import { DataContext } from "./context";
import { useI18n, type I18n } from "./i18n";
import { hasJapanese, objectiveJa } from "./translate";
import type { GameObjective, Quest } from "./types";

/** One objective as the UI shows it, from the game data when available, else from the wiki. */
export interface Obj {
  /** progress key: the game objective id, or "w<index>" for wiki-only objectives */
  key: string;
  kind: string;
  text: string;
  /** times it has to be done (1 = a checkbox) */
  target: number;
  fir: boolean;
  optional: boolean;
  maps: string[];
}

/** English objective text in Japanese mode: our own translation when the sentence is known */
const jaOf = (en: string, i18n: I18n) => objectiveJa(en, i18n.item) ?? en;

/** a game objective's text in the current language (tarkov.dev leaves some untranslated) */
export function gameObjText(o: GameObjective, i18n: I18n): string {
  if (i18n.lang !== "ja") return o.text_en || o.text_ja || "";
  if (o.text_ja && hasJapanese(o.text_ja)) return o.text_ja;
  return o.text_en ? jaOf(o.text_en, i18n) : o.text_ja || "";
}

export function objectivesOf(q: Quest, game: Record<string, GameObjective[]>, i18n: I18n): Obj[] {
  const g = game[q.id];
  if (g && g.length > 0) {
    return g.map((o) => ({
      key: o.id,
      kind: o.kind,
      text: gameObjText(o, i18n),
      target: o.count && o.count > 1 ? o.count : 1,
      fir: o.fir,
      optional: o.optional,
      maps: o.maps,
    }));
  }
  return q.objectives.map((o, i) => ({
    key: `w${i}`,
    kind: o.kind,
    text: i18n.lang === "ja" && !hasJapanese(o.text) ? jaOf(o.text, i18n) : o.text,
    target: o.qty && o.qty > 1 ? o.qty : 1,
    fir: o.fir,
    optional: false,
    maps: o.maps,
  }));
}

/** `(quest) => objectives` for the current language, cached per quest. */
export function useObjectives(): (q: Quest) => Obj[] {
  const { game } = useContext(DataContext);
  const i18n = useI18n();
  return useMemo(() => {
    const cache = new Map<string, Obj[]>();
    return (q: Quest) => {
      let v = cache.get(q.id);
      if (!v) cache.set(q.id, (v = objectivesOf(q, game, i18n)));
      return v;
    };
  }, [game, i18n]);
}

/** Required objectives completed / total (optional ones don't count). */
export function progressOf(objs: Obj[], counts: Record<string, number> | undefined): { done: number; total: number } {
  const req = objs.filter((o) => !o.optional);
  const done = counts ? req.filter((o) => (counts[o.key] ?? 0) >= o.target).length : 0;
  return { done, total: req.length };
}
