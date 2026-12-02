import { useState } from "react";
import { kindLabel, useI18n } from "../i18n";
import type { Obj } from "../objectives";

interface Props {
  objs: Obj[];
  /** objective key -> count done */
  counts: Record<string, number> | undefined;
  onSet: (key: string, count: number) => void;
  /** show the per-objective map chips (task detail) */
  showMaps?: boolean;
  /** fold finished objectives into one "N done ▸" line (raid cards) */
  collapseDone?: boolean;
}

/**
 * Objectives with progress controls: a [−] n/N [+] counter when the objective has a quantity,
 * otherwise a large check button. Clicking the text of a check-type objective toggles it too.
 */
export default function ObjectiveList({ objs, counts, onSet, showMaps = false, collapseDone = false }: Props) {
  const { lang, tr } = useI18n();
  const [openDone, setOpenDone] = useState(false);
  const isDone = (key: string, target: number) => (counts?.[key] ?? 0) >= target;
  const doneCount = objs.filter((o) => isDone(o.key, o.target)).length;
  const fold = collapseDone && !openDone && doneCount > 0;
  if (objs.length === 0) {
    return <p className="muted">{tr("目標を読み取れませんでした(Wikiの書式が想定外の可能性)。", "No objectives could be read (unexpected wiki format?).")}</p>;
  }
  return (
    <ol className="objectives prog">
      {collapseDone && doneCount > 0 && (
        <li className="done-fold">
          <button className="link" onClick={() => setOpenDone(!openDone)}>
            {openDone ? "▾" : "▸"} {tr(`完了済み ${doneCount}件`, `${doneCount} done`)}
          </button>
        </li>
      )}
      {objs.map((o) => {
        if (fold && isDone(o.key, o.target)) return null;
        const n = Math.min(counts?.[o.key] ?? 0, o.target);
        const done = n >= o.target;
        const toggle = () => onSet(o.key, done ? 0 : 1);
        return (
          <li key={o.key} className={done ? "obj-done" : ""}>
            {o.target > 1 ? (
              <span className="counter">
                <button title={tr("1つ減らす", "One less")} disabled={n <= 0} onClick={() => onSet(o.key, n - 1)}>−</button>
                <b>{n}/{o.target}</b>
                <button title={tr("1つ増やす", "One more")} disabled={done} onClick={() => onSet(o.key, n + 1)}>+</button>
              </span>
            ) : (
              <button className={`obj-check ${done ? "on" : ""}`} title={done ? tr("未完了に戻す", "Mark as not done") : tr("完了にする", "Mark as done")} onClick={toggle}>
                {done ? "✓" : ""}
              </button>
            )}
            <span className={`obj-text ${o.target === 1 ? "clickable" : ""}`} onClick={o.target === 1 ? toggle : undefined}>
              <span className={`kind k-${o.kind}`}>{kindLabel(o.kind, lang)}</span> {o.text}
              {o.fir && <span className="chip fir">FIR</span>}
              {o.optional && <span className="chip">{tr("任意", "optional")}</span>}
              {showMaps && o.maps.map((m) => <span key={m} className="chip map">{m}</span>)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
