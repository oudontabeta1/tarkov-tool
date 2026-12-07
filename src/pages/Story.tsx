import { useMemo, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { Actions } from "../App";
import { ItemIcon } from "../components/Icons";
import { useI18n } from "../i18n";
import { storyStepJa } from "../translate";
import type { Status, StoryChapter, StoryStep, UserState } from "../types";
import { wikiUrl } from "../util";

/** progress / status of a chapter is saved like a task's, under this id (per profile) */
export const storyKey = (c: StoryChapter) => `story:${c.id}`;

const STATES: [Status, string, string][] = [
  ["todo", "未着手", "Not started"],
  ["planned", "進行中", "In progress"],
  ["done", "完了", "Done"],
];

/** required objectives done / total */
function stats(c: StoryChapter, counts: Record<string, number> | undefined) {
  const req = c.steps.filter((s) => s.kind === "objective" && !s.optional);
  return { done: req.filter((s) => (counts?.[s.key] ?? 0) > 0).length, total: req.length };
}

function Steps({ c, user, actions, hideDone }: { c: StoryChapter; user: UserState; actions: Actions; hideDone: boolean }) {
  const { lang, tr, item } = useI18n();
  const counts = user.progress[storyKey(c)];
  const status = user.status[storyKey(c)] ?? "todo";
  const text = (s: StoryStep) => (lang === "ja" ? storyStepJa(s.text, item) ?? s.text : s.text);
  const toggle = (s: StoryStep, done: boolean) => {
    actions.setProgress(storyKey(c), s.key, done ? 0 : 1);
    // checking the first objective starts the chapter
    if (!done && status === "todo") actions.setStatus(storyKey(c), "planned");
  };
  return (
    <ol className="objectives prog story-steps">
      {c.steps.map((s, i) => {
        if (s.kind === "branch") {
          return (
            <li key={i} className="step-branch">
              <span>{s.text}</span>
              {s.endings.map((e) => <span key={e} className="chip ending">{tr(`${e} エンド`, `${e} ending`)}</span>)}
            </li>
          );
        }
        if (s.kind === "condition") return <li key={i} className="step-cond">{s.text}</li>;
        if (s.kind === "note") return <li key={i} className="step-note">{s.text}</li>;
        const done = (counts?.[s.key] ?? 0) > 0;
        if (hideDone && done) return null;
        return (
          <li key={i} className={`${done ? "obj-done" : ""} depth-${Math.min(s.depth, 2)}`}>
            <button
              className={`obj-check ${done ? "on" : ""}`}
              aria-pressed={done}
              title={done ? tr("未完了に戻す", "Mark as not done") : tr("完了にする", "Mark as done")}
              onClick={() => toggle(s, done)}
            >
              {done ? "✓" : ""}
            </button>
            <span className="obj-text clickable" title={lang === "ja" ? s.text : undefined} onClick={() => toggle(s, done)}>
              {text(s)}
              {s.optional && <span className="chip">{tr("任意", "optional")}</span>}
              {s.maps.map((m) => <span key={m} className="chip map">{m}</span>)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Chapter({ c, user, actions }: { c: StoryChapter; user: UserState; actions: Actions }) {
  const { tr } = useI18n();
  const [hideDone, setHideDone] = useState(false);
  const status = user.status[storyKey(c)] ?? "todo";
  const st = stats(c, user.progress[storyKey(c)]);
  const url = wikiUrl(c.page);
  return (
    <div className="detail">
      <div className="detail-head">
        <ItemIcon file={c.icon} size={64} />
        <div className="detail-title">
          <h2>{c.title}</h2>
          <div className="meta-line">
            <span>{tr("ストーリー章", "Story chapter")}</span>
            <span className="chip prog">{tr("目標", "Objectives")} {st.done}/{st.total}</span>
          </div>
        </div>
        <div className="detail-tools">
          <button className="small-btn" title={url} onClick={() => openUrl(url).catch(() => {})}>Wiki ↗</button>
        </div>
      </div>

      <div className="status-buttons">
        {STATES.map(([s, ja, en]) => (
          <button key={s} className={`st-btn st-${s} ${status === s ? "on" : ""}`} onClick={() => actions.setStatus(storyKey(c), s)}>
            {tr(ja, en)}
          </button>
        ))}
      </div>

      {c.description && <blockquote className="story-quote">{c.description}</blockquote>}

      {c.requirements.length > 0 && (
        <>
          <h3>{tr("始め方", "How it starts")}</h3>
          <ul className="plain story-text">
            {c.requirements.map((r, i) => <li key={i}>{r.replace(/^・/, "")}</li>)}
          </ul>
        </>
      )}

      <div className="story-obj-head">
        <h3>{tr("目標", "Objectives")}</h3>
        <label className="inline-check">
          <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} />
          {tr("完了した目標を隠す", "Hide finished objectives")}
        </label>
      </div>
      <p className="muted small">
        {tr(
          "分岐(「If …」の見出し)は、選んだルートの目標だけチェックしてください。文章は Wiki の英語を元に、決まった言い回しだけ日本語にしています(元の文はマウスを乗せると出ます)。",
          "Where the chapter branches (“If …” headings), check only the route you took.",
        )}
      </p>
      <Steps c={c} user={user} actions={actions} hideDone={hideDone} />

      {c.rewards.length > 0 && (
        <>
          <h3>{tr("報酬", "Rewards")}</h3>
          <ul className="plain story-text">
            {c.rewards.map((r, i) => <li key={i}>{r.replace(/^・/, "")}</li>)}
          </ul>
        </>
      )}

      {c.guide.length > 0 && (
        <>
          <h3>{tr("攻略ガイド(Wiki・英語)", "Guide (wiki)")}</h3>
          {c.guide.map((g, i) => (
            <details key={i} className="guide">
              <summary>{g.title}</summary>
              <p className="pre story-text">{g.text}</p>
            </details>
          ))}
        </>
      )}
    </div>
  );
}

export default function Story({
  chapters, user, actions, selected, onSelect,
}: {
  chapters: StoryChapter[];
  user: UserState;
  actions: Actions;
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const { tr } = useI18n();
  const label = (s: Status) => STATES.find(([k]) => k === s)!;
  // nothing selected: the first chapter in progress, else the first one
  const current = useMemo(
    () =>
      chapters.find((c) => c.id === selected) ??
      chapters.find((c) => user.status[storyKey(c)] === "planned") ??
      chapters[0],
    [chapters, selected, user.status],
  );
  if (chapters.length === 0) {
    return (
      <div className="pad">
        <p className="muted">
          {tr(
            "ストーリーのデータがまだありません。設定画面の「今すぐ同期」を実行すると、Wiki から全章を取得します。",
            "No story data yet. Run “Sync now” in Settings to download the chapters from the wiki.",
          )}
        </p>
      </div>
    );
  }
  return (
    <div className="split">
      <section className="list-pane">
        <div className="filters">
          <div className="muted small">
            {tr(
              `全 ${chapters.length} 章 / 完了 ${chapters.filter((c) => user.status[storyKey(c)] === "done").length}`,
              `${chapters.length} chapters / ${chapters.filter((c) => user.status[storyKey(c)] === "done").length} done`,
            )}
          </div>
        </div>
        <ul className="task-list">
          {chapters.map((c) => {
            const st = user.status[storyKey(c)] ?? "todo";
            const p = stats(c, user.progress[storyKey(c)]);
            const [, ja, en] = label(st);
            return (
              <li key={c.id} className={`task-item ${current?.id === c.id ? "sel" : ""} st-${st}`}>
                <button className="task-row story-row" onClick={() => onSelect(c.id)}>
                  <ItemIcon file={c.icon} size={44} />
                  <span className="main">
                    <span className="title">{c.title}</span>
                    <span className="chips">
                      {st !== "todo" && <span className={`chip st-${st}`}>{tr(ja, en)}</span>}
                      <span className="chip prog">{tr("目標", "Obj.")} {p.done}/{p.total}</span>
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <section className="detail-pane">{current && <Chapter key={current.id} c={current} user={user} actions={actions} />}</section>
    </div>
  );
}
