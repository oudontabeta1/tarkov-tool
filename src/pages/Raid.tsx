import { useMemo, useRef, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { Actions } from "../App";
import { TraderAvatar } from "../components/Icons";
import MapCanvas, { colorOf, type MapCanvasHandle } from "../components/MapCanvas";
import ObjectiveList from "../components/ObjectiveList";
import WikiLink from "../components/WikiLink";
import type { MapData, Quest, UserState } from "../types";
import { useI18n } from "../i18n";
import { progressOf, useObjectives } from "../objectives";
import { MAPS, wikiUrl } from "../util";

interface Props {
  tasks: Quest[];
  user: UserState;
  mapData: MapData;
  actions: Actions;
  /** selected map (shared with the Map tab and remembered between runs) */
  map: string;
  onMap: (map: string) => void;
  /** jump to the task's detail view (Tasks tab) */
  onOpen: (id: string) => void;
  /** whether the tab is shown (Leaflet can't lay out inside a hidden element) */
  active: boolean;
}

/**
 * Raid mode: the "今やる" tasks of one map with per-objective progress on the left,
 * their objective points on the map on the right, and "raid end" pinned at the bottom.
 */
export default function Raid({ tasks, user, mapData, actions, map, onMap, onOpen, active }: Props) {
  // explicit ticks of the "complete at raid end" box; untouched tasks follow their objective progress
  const [override, setOverride] = useState<Map<string, boolean>>(new Map());
  const [focus, setFocus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState(false);
  const canvas = useRef<MapCanvasHandle>(null);
  const { tr } = useI18n();
  const objsOf = useObjectives();

  const byId = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  const planned = useMemo(
    () => tasks.filter((t) => user.status[t.id] === "planned" && (t.maps.length === 0 || t.maps.includes(map))),
    [tasks, user, map],
  );
  const candidates = useMemo(() => tasks.filter((t) => !user.status[t.id] && t.maps.includes(map)), [tasks, user, map]);
  const plannedPerMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of tasks) if (user.status[t.id] === "planned") for (const n of t.maps) m.set(n, (m.get(n) ?? 0) + 1);
    return m;
  }, [tasks, user]);

  const info = mapData.maps.find((m) => m.name === map);
  const points = useMemo(() => mapData.points.filter((p) => p.map === map), [mapData.points, map]);
  const withPoints = useMemo(() => new Set(points.map((p) => p.task_id)), [points]);
  const visible = useMemo(() => new Set(planned.map((t) => t.id).filter((id) => withPoints.has(id))), [planned, withPoints]);

  const allDone = (t: Quest) => {
    const p = progressOf(objsOf(t), user.progress[t.id]);
    return p.total > 0 && p.done === p.total;
  };
  const isChecked = (t: Quest) => override.get(t.id) ?? allDone(t);
  const setChecked = (id: string, v: boolean) => setOverride((o) => new Map(o).set(id, v));
  const chosen = planned.filter(isChecked);

  const selectMap = (m: string) => {
    onMap(m);
    setOverride(new Map());
    setFocus(null);
  };
  const pick = (id: string) => {
    setFocus(id);
    canvas.current?.fitTask(id);
  };

  const finish = async () => {
    setBusy(true);
    try {
      await actions.finishRaid(map, chosen.map((t) => t.id));
      setOverride(new Map());
      setFocus(null);
    } finally {
      setBusy(false);
    }
  };

  /** Open the wiki page of every task shown in the system browser (one tab each). */
  const openAllInBrowser = async () => {
    if (planned.length === 0) return;
    if (planned.length > 8 && !confirm(tr(`${planned.length} 件のタスクのWikiページをブラウザで開きます。よろしいですか?`, `Open the wiki pages of ${planned.length} tasks in the browser?`))) return;
    setOpening(true);
    try {
      for (const t of planned) {
        await openUrl(wikiUrl(t.title)).catch(() => {});
        await new Promise((r) => setTimeout(r, 250)); // let the browser keep up
      }
    } finally {
      setOpening(false);
    }
  };

  return (
    <div className="raid2">
      <div className="map-picker">
        {MAPS.map((m) => {
          const n = plannedPerMap.get(m) ?? 0;
          return (
            <button key={m} className={`${m === map ? "active" : ""} ${n ? "has" : ""}`} onClick={() => selectMap(m)}>
              {m}
              {n > 0 && <span className="count">{n}</span>}
            </button>
          );
        })}
      </div>

      <div className="raid-body">
        <section className="raid-list">
          <div className="raid-scroll">
            <div className="raid-head">
              <h3>{tr("「今やる」タスク", "Active tasks")}({planned.length})</h3>
              <span className="spacer" />
              <button className="small-btn" onClick={() => actions.openMap(map)} title={tr("Wikiのインタラクティブマップを別ウィンドウで開く", "Open the wiki's interactive map in a new window")}>🗺 Wiki</button>
              <button className="small-btn" disabled={planned.length === 0 || opening} onClick={openAllInBrowser} title={tr("表示中のタスクのWikiページを、すべてブラウザで開きます", "Open the wiki page of every task shown in the browser")}>
                {opening ? tr("開いています…", "Opening…") : tr("🌐 全部ブラウザで", "🌐 Open all in browser")}
              </button>
            </div>
            {planned.length === 0 && (
              <p className="muted">
                {tr(
                  "このマップで「今やる」にしたタスクはありません。下の候補から追加するか、タスク画面の「+」で追加してください。",
                  "No active tasks on this map. Add some from the candidates below, or with “+” on the Tasks screen.",
                )}
              </p>
            )}
            {planned.map((t) => {
              const checked = isChecked(t);
              const objs = objsOf(t);
              const prog = progressOf(objs, user.progress[t.id]);
              return (
                <div key={t.id} className={`rcard ${checked ? "checked" : ""} ${focus === t.id ? "sel" : ""}`}>
                  <div className="rcard-head" onClick={() => pick(t.id)} title={withPoints.has(t.id) ? tr("地図でこのタスクの地点に移動", "Show this task's points on the map") : undefined}>
                    {withPoints.has(t.id) ? <span className="dot" style={{ background: colorOf(t.id) }} /> : <span className="dot none" title={tr("地点データなし", "No point data")} />}
                    <TraderAvatar name={t.trader} size={36} />
                    <span className="rcard-title">{t.title}</span>
                    <span className="muted small">{prog.done}/{prog.total}</span>
                  </div>
                  <ObjectiveList objs={objs} counts={user.progress[t.id]} onSet={(k, n) => actions.setProgress(t.id, k, n)} />
                  <div className="rcard-foot">
                    <label className="finish-check" title={tr("「レイド終了」でこのタスクを完了にする(目標がすべて終わると自動でチェックされます)", "Mark this task done at raid end (ticked automatically when every objective is done)")}>
                      <input type="checkbox" checked={checked} onChange={(e) => setChecked(t.id, e.target.checked)} />
                      {tr("レイド終了で完了", "Done at raid end")}
                    </label>
                    <span className="spacer" />
                    <button className="small-btn" onClick={() => onOpen(t.id)}>{tr("詳細 ▶", "Details ▶")}</button>
                    <WikiLink title={t.title} />
                    <button className="link" onClick={() => actions.setStatus(t.id, "todo")}>{tr("外す", "Remove")}</button>
                  </div>
                </div>
              );
            })}

            <details>
              <summary>{tr(`このマップの未着手タスク(${candidates.length})から「今やる」に追加`, `Add from this map's tasks not started (${candidates.length})`)}</summary>
              <ul className="plain candidates">
                {candidates.map((t) => (
                  <li key={t.id}>
                    <button className="link" onClick={() => actions.setStatus(t.id, "planned")}>{tr("＋ 今やる", "+ Active")}</button>
                    <button className="link title-link" onClick={() => onOpen(t.id)}>{t.title}</button>
                    <span className="muted small"> {t.trader}</span>
                  </li>
                ))}
              </ul>
            </details>
          </div>

          <div className="raid-finish">
            <button className="primary" disabled={busy || chosen.length === 0} onClick={finish}>
              {tr(`レイド終了:${chosen.length} 件を完了にする`, `End raid: mark ${chosen.length} done`)}
            </button>
          </div>
        </section>

        <section className="raid-map">
          {!active ? null : info ? (
            <>
              <MapCanvas
                ref={canvas}
                info={info}
                points={points}
                visible={visible}
                byId={byId}
                focus={focus}
                fitKey={`raid|${visible.size > 0}`}
                onOpenTask={onOpen}
              />
              {visible.size === 0 && <div className="map-note">{tr("「今やる」タスクのうち、このマップに地点データがあるものはありません。", "None of the active tasks has point data on this map.")}</div>}
            </>
          ) : (
            <p className="muted pad">
              {mapData.maps.length === 0
                ? tr("マップの座標データがありません。「Wikiから同期」を実行してください。", "No map data yet. Run “Sync from wiki”.")
                : tr(`${map} の地図データはありません。`, `No map data for ${map}.`)}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
