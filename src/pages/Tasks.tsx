import { useEffect, useMemo, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { Actions } from "../App";
import { ItemIcon, TraderAvatar } from "../components/Icons";
import ObjectiveList from "../components/ObjectiveList";
import { MoneyIcon, RepLine, SkillIcon, UnlockIcon, XpIcon } from "../components/RewardIcons";
import type { Quest, Status, Tag, UserState } from "../types";
import { statusLabel, useI18n } from "../i18n";
import { progressOf, useObjectives } from "../objectives";
import { MAPS, fmt, isLocked, slug, taskScore, wikiUrl } from "../util";

type StatusFilter = "all" | "open" | Status | "locked";
const TAG_COLORS = ["#8aa4ff", "#ffb454", "#7ad6a0", "#ff7a90", "#c792ea", "#5ccfe6"];

interface Props {
  tasks: Quest[];
  user: UserState;
  actions: Actions;
  selected: string | null;
  onSelect: (id: string) => void;
  /** quests that have positions on a map */
  pointInfo: Record<string, { count: number; maps: string[] }>;
  onShowOnMap: (id: string) => void;
}

export default function Tasks({ tasks, user, actions, selected, onSelect, pointInfo, onShowOnMap }: Props) {
  const [query, setQuery] = useState("");
  const [trader, setTrader] = useState("");
  const [map, setMap] = useState("");
  const [status, setStatus] = useState<StatusFilter>("open");
  const [tag, setTag] = useState(0);
  const { lang, tr, item } = useI18n();
  const objsOf = useObjectives();

  const done = (id: string) => user.status[id] === "done";
  const byId = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  const traders = useMemo(() => [...new Set(tasks.map((t) => t.trader).filter(Boolean))], [tasks]);

  const list = useMemo(() => {
    const scored: { t: Quest; score: number }[] = [];
    for (const t of tasks) {
      const st = user.status[t.id] ?? "todo";
      if (trader && t.trader !== trader) continue;
      if (map && !t.maps.includes(map)) continue;
      if (tag && !(user.task_tags[t.id] ?? []).includes(tag)) continue;
      const locked = st !== "done" && isLocked(t, done);
      const ok =
        status === "all" ? true : status === "open" ? st !== "done" && !locked : status === "locked" ? locked : st === status;
      if (!ok) continue;
      let score = taskScore(query, t);
      if (score === 0 && lang === "ja" && query.trim().length >= 2) {
        // Japanese words: objective text and Japanese item names
        const q = query.trim();
        const hay = [...objsOf(t).map((o) => o.text), ...t.quest_items.map((i) => item(i.item)), ...t.rewards.items.map((i) => item(i.name))];
        if (hay.some((h) => h.includes(q))) score = 100;
      }
      if (score > 0) scored.push({ t, score });
    }
    if (query.trim()) scored.sort((a, b) => b.score - a.score);
    return scored.map((x) => x.t);
  }, [tasks, user, query, trader, map, status, tag, lang, objsOf, item]);

  useEffect(() => {
    if (selected) document.getElementById(`task-${selected}`)?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  const current = (selected && byId.get(selected)) || null;
  const doneCount = tasks.filter((t) => done(t.id)).length;

  return (
    <div className="split">
      <section className="list-pane">
        <div className="filters">
          <input placeholder={tr("検索(例: bgc → Background Check / 目標やアイテムの日本語名でもOK)", "Search (e.g. bgc → Background Check)")} value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="trader-chips">
            <button className={`tchip ${trader === "" ? "on" : ""}`} onClick={() => setTrader("")}>{tr("全員", "All")}</button>
            {traders.map((t) => (
              <button key={t} className={`tchip ${trader === t ? "on" : ""}`} title={t} onClick={() => setTrader(trader === t ? "" : t)}>
                <TraderAvatar name={t} size={44} />
              </button>
            ))}
          </div>
          <div className="row">
            <select value={map} onChange={(e) => setMap(e.target.value)}>
              <option value="">{tr("全マップ", "All maps")}</option>
              {MAPS.map((m) => <option key={m}>{m}</option>)}
            </select>
            <select value={tag} onChange={(e) => setTag(Number(e.target.value))}>
              <option value={0}>{tr("全タグ", "All tags")}</option>
              {user.tags.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          <select value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)}>
            <option value="open">{tr("進行可能(未完了・解放済み)", "Available (not done, unlocked)")}</option>
            <option value="planned">{statusLabel("planned", lang)}</option>
            <option value="todo">{statusLabel("todo", lang)}</option>
            <option value="done">{statusLabel("done", lang)}</option>
            <option value="locked">{tr("未解放(前提未完了)", "Locked (prerequisites not done)")}</option>
            <option value="all">{tr("すべて", "All")}</option>
          </select>
          <div className="muted small">
            {tr(`${list.length} 件表示 / 全 ${tasks.length} 件(完了 ${doneCount})`, `Showing ${list.length} of ${tasks.length} (${doneCount} done)`)}
          </div>
        </div>
        <ul className="task-list">
          {list.map((t) => {
            const st = user.status[t.id] ?? "todo";
            const locked = st !== "done" && isLocked(t, done);
            const prog = st !== "done" && user.progress[t.id] ? progressOf(objsOf(t), user.progress[t.id]) : null;
            return (
              <li key={t.id} id={`task-${t.id}`} className={`task-item ${selected === t.id ? "sel" : ""} st-${st}`}>
                <button className="task-row" onClick={() => onSelect(t.id)}>
                  <TraderAvatar name={t.trader} size={48} />
                  <span className="main">
                    <span className="title">
                      {locked && "🔒 "}
                      {t.title}
                    </span>
                    <span className="meta">
                      {pointInfo[t.id] && "📍 "}
                      {t.trader}
                      {t.maps.length > 0 && ` · ${t.maps.slice(0, 2).join(", ")}${t.maps.length > 2 ? ` +${t.maps.length - 2}` : ""}`}
                    </span>
                    <span className="chips">
                      {st !== "todo" && <span className={`chip st-${st}`}>{statusLabel(st, lang)}</span>}
                      {prog && <span className="chip prog" title={tr("完了した目標の数", "Objectives done")}>{tr("目標", "Obj.")} {prog.done}/{prog.total}</span>}
                      {(user.task_tags[t.id] ?? []).map((id) => {
                        const g = user.tags.find((x) => x.id === id);
                        return g ? <span key={id} className="chip" style={{ borderColor: g.color, color: g.color }}>{g.name}</span> : null;
                      })}
                    </span>
                  </span>
                </button>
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
      </section>

      <section className="detail-pane">
        {current ? (
          <Detail q={current} user={user} actions={actions} byId={byId} onOpen={onSelect} done={done} points={pointInfo[current.id]} onShowOnMap={onShowOnMap} />
        ) : (
          <p className="muted pad">{tr("左の一覧からタスクを選んでください。", "Pick a task from the list on the left.")}</p>
        )}
      </section>
    </div>
  );
}

/** Detail-pane text size (1 = base), remembered between runs. */
function useScale() {
  const [scale, set] = useState(() => {
    const v = Number(localStorage.getItem("detailScale"));
    return v >= 0.8 && v <= 2 ? v : 1.25;
  });
  return [
    scale,
    (v: number) => {
      const n = Math.min(2, Math.max(0.8, Math.round(v * 100) / 100));
      localStorage.setItem("detailScale", String(n));
      set(n);
    },
  ] as const;
}

function Detail({
  q, user, actions, byId, onOpen, done, points, onShowOnMap,
}: {
  points?: { count: number; maps: string[] };
  onShowOnMap: (id: string) => void;
  q: Quest;
  user: UserState;
  actions: Actions;
  byId: Map<string, Quest>;
  onOpen: (id: string) => void;
  done: (id: string) => boolean;
}) {
  const st = user.status[q.id] ?? "todo";
  const [newTag, setNewTag] = useState("");
  const [copied, setCopied] = useState(false);
  const [scale, setScale] = useScale();
  const { lang, tr, item } = useI18n();
  const objs = useObjectives()(q);
  const url = wikiUrl(q.title);

  const link = (title: string) => {
    const t = byId.get(slug(title));
    return (
      <button key={title} className={`link ${t && done(t.id) ? "is-done" : ""}`} disabled={!t} onClick={() => t && onOpen(t.id)}>
        {title}
        {t && done(t.id) ? " ✓" : ""}
      </button>
    );
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable */
    }
  };

  return (
    <div className="detail" style={{ ["--ds" as string]: scale }}>
      <div className="scale-ctl" title={tr("詳細の文字サイズ", "Text size")}>
        <button className="small-btn" onClick={() => setScale(scale - 0.1)}>A−</button>
        <button className="small-btn" onClick={() => setScale(scale + 0.1)}>A+</button>
      </div>
      <div className="detail-head">
        <TraderAvatar name={q.trader} size={80} />
        <div>
          <h2>{q.title}</h2>
          <div className="meta-line">
            <span>{q.trader}</span>
            {q.loyalty !== null && <span>{tr("忠誠度", "Loyalty")} LL{q.loyalty}</span>}
            {q.player_level !== null && <span>Lv{q.player_level}~</span>}
            {q.kappa && <span>Kappa: {q.kappa}</span>}
          </div>
        </div>
      </div>

      <div className="wiki-url">
        <span className="muted small">Wiki</span>
        <button className="link url" title={tr("ブラウザで開く", "Open in browser")} onClick={() => openUrl(url).catch(() => {})}>{url}</button>
        <button className="small-btn" onClick={copy}>{copied ? tr("コピーしました", "Copied") : tr("コピー", "Copy")}</button>
      </div>

      {points && (
        <div className="map-buttons">
          <span className="muted small">{tr("地点", "Points")}</span>
          <button className="map-btn accent" onClick={() => onShowOnMap(q.id)} title={tr("このタスクの地点を地図に表示", "Show this task's points on the map")}>
            📍 {tr(`地図で見る(${points.count}件 / ${points.maps.join("、")})`, `Show on map (${points.count} / ${points.maps.join(", ")})`)}
          </button>
        </div>
      )}
      {q.maps.length > 0 && (
        <div className="map-buttons">
          <span className="muted small">{tr("マップ", "Maps")}</span>
          {q.maps.map((m) => (
            <button key={m} className="map-btn" onClick={() => actions.openMap(m)} title={tr("Wikiのインタラクティブマップを別ウィンドウで開く", "Open the wiki's interactive map in a new window")}>
              🗺 {m}
            </button>
          ))}
        </div>
      )}

      <div className="status-buttons">
        {(["todo", "planned", "done"] as Status[]).map((s) => (
          <button key={s} className={`st-btn st-${s} ${st === s ? "on" : ""}`} onClick={() => actions.setStatus(q.id, s)}>
            {statusLabel(s, lang)}
          </button>
        ))}
      </div>

      <div className="tag-box">
        {user.tags.map((g: Tag) => {
          const on = (user.task_tags[q.id] ?? []).includes(g.id);
          return (
            <span key={g.id} className="tag-toggle">
              <button className={`chip tagbtn ${on ? "on" : ""}`} style={{ borderColor: g.color, color: on ? "#111" : g.color, background: on ? g.color : "transparent" }} onClick={() => actions.toggleTag(q.id, g.id)}>
                {g.name}
              </button>
              <button className="x" title={tr("タグを削除", "Delete tag")} onClick={() => confirm(tr(`タグ「${g.name}」を削除しますか?`, `Delete the tag “${g.name}”?`)) && actions.deleteTag(g.id)}>×</button>
            </span>
          );
        })}
        <input
          className="tag-input"
          placeholder={tr("+ 新しいタグ", "+ New tag")}
          value={newTag}
          onChange={(e) => setNewTag(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && newTag.trim()) {
              actions.createTag(newTag, TAG_COLORS[user.tags.length % TAG_COLORS.length]);
              setNewTag("");
            }
          }}
        />
      </div>

      {(q.previous.length > 0 || q.previous_see_requirements || q.req_text.length > 0) && (
        <>
          <h3>{tr("前提条件", "Requirements")}</h3>
          {q.previous.length > 0 && (
            <p className="inline-links">
              {tr("前提タスク", "Previous")}{q.previous_any ? tr("(いずれか)", " (any of)") : ""}: {q.previous.map(link)}
            </p>
          )}
          {q.req_text.length > 0 && (
            <ul className="plain">
              {q.req_text.map((t, i) => <li key={i}>{t}</li>)}
            </ul>
          )}
          {q.req_quests.length > 0 && <p className="inline-links">{tr("必要タスク", "Required tasks")}: {q.req_quests.map(link)}</p>}
        </>
      )}

      <h3>{tr("目標", "Objectives")}</h3>
      <ObjectiveList objs={objs} counts={user.progress[q.id]} onSet={(k, n) => actions.setProgress(q.id, k, n)} showMaps />

      {q.quest_items.length > 0 && (
        <>
          <h3>{tr("必要アイテム", "Required items")}</h3>
          <table className="grid small">
            <thead><tr><th></th><th>{tr("アイテム", "Item")}</th><th className="num">{tr("数", "Qty")}</th><th>{tr("種別", "Type")}</th><th>FIR</th></tr></thead>
            <tbody>
              {q.quest_items.map((it) => (
                <tr key={it.item}>
                  <td><ItemIcon name={it.item} size={64} /></td>
                  <td className="item-name">{item(it.item)}</td>
                  <td className="num">{fmt(it.amount)}</td>
                  <td>{it.requirement}</td>
                  <td>{it.fir ? <span className="chip fir">FIR</span> : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <h3>{tr("報酬", "Rewards")}</h3>
      <ul className="rewards">
        {q.rewards.exp !== null && (
          <li><XpIcon size={52} /><span>{tr("経験値", "Experience")} <b>+{q.rewards.exp.toLocaleString()}</b> EXP</span></li>
        )}
        {q.rewards.rep.map((r, i) => <li key={`rep${i}`}><RepLine text={r} size={52} /></li>)}
        {q.rewards.money.map((r, i) => <li key={`m${i}`}><MoneyIcon text={r} size={52} /><span>{r}</span></li>)}
        {q.rewards.skills.map((r, i) => <li key={`s${i}`}><SkillIcon size={52} /><span>{r}</span></li>)}
        {q.rewards.items.map((r, i) => (
          <li key={`i${i}`}><ItemIcon name={r.name} size={56} /><span>{r.qty}× {item(r.name)}</span></li>
        ))}
        {q.rewards.unlocks.map((r, i) => <li key={`u${i}`}><UnlockIcon size={52} /><span>{r}</span></li>)}
        {q.rewards.other.map((r, i) => <li key={`o${i}`} className="plain-reward"><span>{r}</span></li>)}
      </ul>

      {q.leads_to.length > 0 && <p className="inline-links">{tr("次のタスク", "Leads to")}: {q.leads_to.map(link)}</p>}
      <p className="muted small">
        {tr(`出典: Escape from Tarkov Wiki「${q.title}」(CC BY-SA)`, `Source: Escape from Tarkov Wiki “${q.title}” (CC BY-SA)`)}
        {objs.length > 0 && !objs[0].key.startsWith("w") ? tr(" / 目標: tarkov.dev", " / objectives: tarkov.dev") : ""}
      </p>
    </div>
  );
}
