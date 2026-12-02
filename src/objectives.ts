import { useContext, useMemo } from "react";
import { DataContext } from "./context";
import { useI18n, type Lang } from "./i18n";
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

export function objectivesOf(q: Quest, game: Record<string, GameObjective[]>, lang: Lang): Obj[] {
  const g = game[q.id];
  if (g && g.length > 0) {
    return g.map((o) => ({
      key: o.id,
      kind: o.kind,
      text: (lang === "ja" ? o.text_ja || o.text_en : o.text_en || o.text_ja) || "",
      target: o.count && o.count > 1 ? o.count : 1,
      fir: o.fir,
      optional: o.optional,
      maps: o.maps,
    }));
  }
  return q.objectives.map((o, i) => ({
    key: `w${i}`,
    kind: o.kind,
    text: o.text,
    target: o.qty && o.qty > 1 ? o.qty : 1,
    fir: o.fir,
    optional: false,
    maps: o.maps,
  }));
}

/** `(quest) => objectives` for the current language, cached per quest. */
export function useObjectives(): (q: Quest) => Obj[] {
  const { game } = useContext(DataContext);
  const { lang } = useI18n();
  return useMemo(() => {
    const cache = new Map<string, Obj[]>();
    return (q: Quest) => {
      let v = cache.get(q.id);
      if (!v) cache.set(q.id, (v = objectivesOf(q, game, lang)));
      return v;
    };
  }, [game, lang]);
}

/** Required objectives completed / total (optional ones don't count). */
export function progressOf(objs: Obj[], counts: Record<string, number> | undefined): { done: number; total: number } {
  const req = objs.filter((o) => !o.optional);
  const done = counts ? req.filter((o) => (counts[o.key] ?? 0) >= o.target).length : 0;
  return { done, total: req.length };
}
