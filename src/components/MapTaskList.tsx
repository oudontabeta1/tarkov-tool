import type { Actions } from "../App";
import { useI18n } from "../i18n";
import type { Quest, Status, TaskPoint } from "../types";
import { TraderAvatar } from "./Icons";
import { colorOf } from "./MapCanvas";

interface Props {
  /** tasks that have points on this map, in the chosen mode */
  listed: Quest[];
  points: TaskPoint[];
  status: (id: string) => Status;
  hidden: Set<string>;
  onHidden: (h: Set<string>) => void;
  focus: string | null;
  /** zoom the map to a task */
  onFit: (id: string) => void;
  onOpen: (id: string) => void;
  actions: Actions;
}

/** Task list next to the map when browsing every (or every unfinished) task of a map. */
export default function MapTaskList({ listed, points, status, hidden, onHidden, focus, onFit, onOpen, actions }: Props) {
  const { tr } = useI18n();
  const toggle = (id: string) => {
    const n = new Set(hidden);
    if (!n.delete(id)) n.add(id);
    onHidden(n);
  };
  return (
    <>
      <div className="row small map-list-tools">
        <button className="small-btn" onClick={() => onHidden(new Set())}>{tr("すべて表示", "Show all")}</button>
        <button className="small-btn" onClick={() => onHidden(new Set(listed.map((t) => t.id)))}>{tr("すべて非表示", "Hide all")}</button>
        <span className="muted">{tr(`${listed.length} 件`, `${listed.length} tasks`)}</span>
      </div>
      <ul className="map-tasks">
        {listed.length === 0 && <li className="muted pad-s">{tr("このマップに表示できる地点はありません。", "Nothing to show on this map.")}</li>}
        {listed.map((t) => {
          const n = points.filter((p) => p.task_id === t.id).length;
          const st = status(t.id);
          return (
            <li key={t.id} className={focus === t.id ? "sel" : ""}>
              <input type="checkbox" checked={!hidden.has(t.id)} onChange={() => toggle(t.id)} title={tr("地図に表示", "Show on map")} />
              <span className="dot" style={{ background: colorOf(t.id) }} />
              <TraderAvatar name={t.trader} size={32} />
              <button className="link title-link" onClick={() => onFit(t.id)} title={tr("この地点に移動", "Go to the points")}>
                {t.title}
              </button>
              <span className="muted small">{n}</span>
              <button className="small-btn" onClick={() => onOpen(t.id)}>{tr("詳細", "Details")}</button>
              {st !== "done" && (
                <button
                  className={`plus ${st === "planned" ? "on" : ""}`}
                  title={st === "planned" ? tr("「今やる」から外す", "Remove from Active") : tr("「今やる」に追加", "Add to Active")}
                  onClick={() => actions.setStatus(t.id, st === "planned" ? "todo" : "planned")}
                >
                  {st === "planned" ? "✓" : "+"}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
