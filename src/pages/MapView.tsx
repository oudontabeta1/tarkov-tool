import { useMemo, useRef, useState } from "react";
import type { Actions } from "../App";
import { TraderAvatar } from "../components/Icons";
import MapCanvas, { colorOf, type MapCanvasHandle } from "../components/MapCanvas";
import type { MapData, MapMode, Quest, UserState } from "../types";
import { useI18n } from "../i18n";
import { MAPS } from "../util";

const MODES: [MapMode, string, string][] = [
  ["planned", "今やる", "Active"], ["open", "未完了すべて", "Not done"], ["all", "すべて", "All"], ["task", "選んだ1件", "Selected"],
];

interface Props {
  tasks: Quest[];
  user: UserState;
  mapData: MapData;
  actions: Actions;
  map: string;
  mode: MapMode;
  focus: string | null;
  onChange: (patch: { map?: string; mapMode?: MapMode; mapTask?: string | null }) => void;
  onOpenTask: (id: string) => void;
}

export default function MapView({ tasks, user, mapData, actions, map, mode, focus, onChange, onOpenTask }: Props) {
  const info = mapData.maps.find((m) => m.name === map) ?? mapData.maps[0];
  const status = (id: string) => user.status[id] ?? "todo";
  const byId = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const { tr } = useI18n();

  const countByMap = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const p of mapData.points) m.set(p.map, (m.get(p.map) ?? new Set()).add(p.task_id));
    return m;
  }, [mapData.points]);

  const mapPoints = useMemo(() => mapData.points.filter((p) => p.map === info?.name && byId.has(p.task_id)), [mapData.points, info, byId]);

  const listed = useMemo(() => {
    const ids = new Set(mapPoints.map((p) => p.task_id));
    const allowed = (id: string) =>
      mode === "task" ? id === focus : mode === "planned" ? status(id) === "planned" : mode === "open" ? status(id) !== "done" : true;
    return tasks.filter((t) => ids.has(t.id) && allowed(t.id));
    // eslint-disable-next-line
  }, [tasks, mapPoints, mode, focus, user]);

  const visible = useMemo(() => new Set(listed.filter((t) => !hidden.has(t.id)).map((t) => t.id)), [listed, hidden]);
  const canvas = useRef<MapCanvasHandle>(null);
  const fitTask = (id: string) => {
    canvas.current?.fitTask(id);
    onChange({ mapTask: id });
  };
  const toggle = (id: string) =>
    setHidden((h) => {
      const n = new Set(h);
      if (!n.delete(id)) n.add(id);
      return n;
    });

  if (mapData.maps.length === 0) {
    return (
      <div className="pad">
        <p>{tr("マップの座標データがありません。「Wikiから同期」を実行してください。", "No map data yet. Run “Sync from wiki”.")}</p>
        {mapData.last_error && <p className="bad small">{tr("前回の取得エラー", "Last error")}: {mapData.last_error}</p>}
      </div>
    );
  }
  const order = (n: string) => MAPS.indexOf(n);

  return (
    <div className="mapview">
      <aside className="map-side">
        <div className="map-controls">
          <select value={info?.name} onChange={(e) => onChange({ map: e.target.value })}>
            {[...mapData.maps].sort((a, b) => order(a.name) - order(b.name)).map((m) => (
              <option key={m.name} value={m.name}>
                {m.name}({countByMap.get(m.name)?.size ?? 0})
              </option>
            ))}
          </select>
          <div className="mode-tabs">
            {MODES.map(([k, ja, en]) => (
              <button key={k} className={mode === k ? "active" : ""} onClick={() => onChange({ mapMode: k })}>{tr(ja, en)}</button>
            ))}
          </div>
          <div className="row small">
            <button className="small-btn" onClick={() => setHidden(new Set())}>{tr("すべて表示", "Show all")}</button>
            <button className="small-btn" onClick={() => setHidden(new Set(listed.map((t) => t.id)))}>{tr("すべて非表示", "Hide all")}</button>
            <span className="muted">{tr(`${listed.length} 件`, `${listed.length} tasks`)}</span>
          </div>
        </div>
        <ul className="map-tasks">
          {listed.length === 0 && (
            <li className="muted pad-s">
              {mode === "planned"
                ? tr("このマップに「今やる」タスクの地点はありません。モードを「未完了すべて」にするか、タスクの「+」で追加してください。", "No active task has points on this map. Switch to “Not done”, or add tasks with “+”.")
                : tr("表示できる地点がありません。", "Nothing to show.")}
            </li>
          )}
          {listed.map((t) => {
            const n = mapPoints.filter((p) => p.task_id === t.id).length;
            const st = status(t.id);
            return (
              <li key={t.id} className={focus === t.id ? "sel" : ""}>
                <input type="checkbox" checked={!hidden.has(t.id)} onChange={() => toggle(t.id)} title={tr("地図に表示", "Show on map")} />
                <span className="dot" style={{ background: colorOf(t.id) }} />
                <TraderAvatar name={t.trader} size={32} />
                <button className="link title-link" onClick={() => fitTask(t.id)} title={tr("この地点に移動", "Go to the points")}>
                  {t.title}
                </button>
                <span className="muted small">{n}</span>
                <button className="small-btn" onClick={() => onOpenTask(t.id)}>{tr("詳細", "Details")}</button>
                {st !== "done" && (
                  <button className={`plus ${st === "planned" ? "on" : ""}`} title={st === "planned" ? tr("「今やる」から外す", "Remove from Active") : tr("「今やる」に追加", "Add to Active")} onClick={() => actions.setStatus(t.id, st === "planned" ? "todo" : "planned")}>
                    {st === "planned" ? "✓" : "+"}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        <p className="muted small pad-s">
          {tr(
            "座標: tarkov.dev のデータ / 地図画像: tarkov.dev(CC BY-NC-SA)。座標を持たないタスク(討伐のみなど)は表示されません。",
            "Positions: tarkov.dev data / map images: tarkov.dev (CC BY-NC-SA). Tasks without positions (e.g. kill-only) are not shown.",
          )}
        </p>
      </aside>
      <MapCanvas
        ref={canvas}
        info={info}
        points={mapPoints}
        visible={visible}
        byId={byId}
        focus={focus}
        fitKey={`${mode}|${focus}`}
        onOpenTask={onOpenTask}
      />
    </div>
  );
}
