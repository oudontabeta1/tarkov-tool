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
 * Objectives with a large check button each (quantities are shown as "×N", not counted).
 * Clicking the text toggles the objective too.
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
        const done = isDone(o.key, o.target);
        // a check per objective: done stores the full count (partial counts from older versions read as not done)
        const toggle = () => onSet(o.key, done ? 0 : o.target);
        return (
          <li key={o.key} className={done ? "obj-done" : ""}>
            <button
              className={`obj-check ${done ? "on" : ""}`}
              aria-pressed={done}
              title={done ? tr("未完了に戻す", "Mark as not done") : tr("完了にする", "Mark as done")}
              onClick={toggle}
            >
              {done ? "✓" : ""}
            </button>
            <span className="obj-text clickable" onClick={toggle}>
              <span className={`kind k-${o.kind}`}>{kindLabel(o.kind, lang)}</span> {o.text}
              {o.target > 1 && <span className="obj-qty">×{o.target}</span>}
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
