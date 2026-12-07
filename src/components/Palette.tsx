import { useEffect, useMemo, useRef, useState } from "react";
import type { ItemDb, ItemsTab, WikiData } from "../types";
import { useI18n } from "../i18n";
import { fuzzyScore, taskScore } from "../util";
import { ItemIcon, TraderAvatar, UrlIcon } from "./Icons";

interface Hit {
  key: string;
  score: number;
  label: string;
  sub: string;
  trader?: string;
  icon?: string | null;
  /** full image URL (items database) */
  url?: string;
  pick: () => void;
}

const KIND_LABEL = { ammo: ["弾薬", "Ammo"], food: ["食料", "Provisions"], medical: ["医薬品", "Medical"] } as const;

export default function Palette({
  data, itemDb, onTask, onItem, onItemId, onStory, onClose,
}: {
  data: WikiData;
  /** when loaded, item hits open the item search; before that, the ammo / provisions / medical tables */
  itemDb: ItemDb | null;
  onTask: (id: string) => void;
  onItem: (tab: ItemsTab, name: string) => void;
  onItemId: (id: string) => void;
  onStory: (id: string) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const { lang, tr, item } = useI18n();
  useEffect(() => input.current?.focus(), []);

  const hits = useMemo(() => {
    if (!q.trim()) return [] as Hit[];
    const out: Hit[] = [];
    for (const t of data.tasks) {
      const score = taskScore(q, t);
      if (score > 0) out.push({ key: `t:${t.id}`, score, label: t.title, sub: `${tr("タスク", "Task")} · ${t.trader}`, trader: t.trader, pick: () => onTask(t.id) });
    }
    for (const c of data.story) {
      const score = fuzzyScore(q, c.title);
      if (score > 0) out.push({ key: `s:${c.id}`, score, label: c.title, sub: tr("ストーリー", "Story"), icon: c.icon, pick: () => onStory(c.id) });
    }
    if (itemDb) {
      const needle = q.trim();
      for (const it of itemDb.items) {
        let score = Math.max(fuzzyScore(q, it.name), fuzzyScore(q, it.short) * 0.9);
        if (score === 0 && it.name_ja && it.name_ja.includes(needle)) score = 900;
        if (score <= 0) continue;
        const label = lang === "ja" && it.name_ja ? it.name_ja : it.name;
        out.push({ key: `i:${it.id}`, score: score * 0.9, label, sub: `${tr("アイテム", "Item")} · ${it.short}`, url: it.icon, pick: () => onItemId(it.id) });
      }
      return out.sort((a, b) => b.score - a.score).slice(0, 14);
    }
    const items: [Exclude<ItemsTab, "search">, { name: string; icon: string | null }[]][] = [
      ["ammo", data.ammo],
      ["food", data.provisions],
      ["medical", data.medical],
    ];
    for (const [tab, rows] of items) {
      for (const r of rows) {
        const shown = item(r.name);
        let score = fuzzyScore(q, r.name);
        if (score === 0 && shown !== r.name && shown.includes(q.trim())) score = 900;
        const sub = tr(KIND_LABEL[tab][0], KIND_LABEL[tab][1]);
        if (score > 0) out.push({ key: `${tab}:${r.name}`, score: score * 0.95, label: shown, sub, icon: r.icon, pick: () => onItem(tab, r.name) });
      }
    }
    return out.sort((a, b) => b.score - a.score).slice(0, 14);
  }, [q, data, itemDb, onTask, onItem, onItemId, onStory, lang, tr, item]);

  const choose = (h: Hit | undefined) => {
    if (!h) return;
    h.pick();
    onClose();
  };

  return (
    <div className="palette-backdrop" onMouseDown={onClose}>
      <div className="palette" onMouseDown={(e) => e.stopPropagation()}>
        <input
          ref={input}
          value={q}
          placeholder={tr("タスク・ストーリー・アイテムを検索", "Search tasks, story and items")}
          onChange={(e) => { setQ(e.target.value); setSel(0); }}
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose();
            else if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, hits.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
            else if (e.key === "Enter") choose(hits[sel]);
          }}
        />
        <ul>
          {hits.map((h, i) => (
            <li key={h.key} className={i === sel ? "sel" : ""} onMouseEnter={() => setSel(i)} onClick={() => choose(h)}>
              {h.trader ? <TraderAvatar name={h.trader} size={36} /> : h.url ? <UrlIcon src={h.url} size={36} /> : <ItemIcon file={h.icon} size={36} />}
              <span className="label">{h.label}</span>
              <span className="muted small">{h.sub}</span>
            </li>
          ))}
          {q.trim() && hits.length === 0 && <li className="muted">{tr("一致するものがありません", "No matches")}</li>}
        </ul>
        <div className="muted small hint">{tr("↑↓ で選択 / Enter で開く / Esc で閉じる", "↑↓ select / Enter open / Esc close")}</div>
      </div>
    </div>
  );
}
