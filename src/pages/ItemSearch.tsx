import { useDeferredValue, useMemo, useState, type ReactNode } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Icon, TraderAvatar, UrlIcon } from "../components/Icons";
import { relativeTime, useI18n } from "../i18n";
import type { ItemCount, ItemDb, ItemInfo, ItemsTab, Quest, TraderInfo, WikiData } from "../types";
import { fuzzyScore } from "../util";

/** item categories of the filter (tarkov.dev item types) */
const CATEGORIES: [string, string, string, (i: ItemInfo) => boolean][] = [
  ["all", "すべて", "All", () => true],
  ["task", "タスクで使う", "Needed for tasks", (i) => !!i.tasks?.length],
  ["keys", "鍵・キーカード", "Keys", (i) => i.types.includes("keys")],
  ["meds", "医薬品", "Medical", (i) => i.types.includes("meds")],
  ["provisions", "食料・飲料", "Provisions", (i) => i.types.includes("provisions")],
  ["barter", "物々交換品", "Barter items", (i) => i.types.includes("barter")],
  ["ammo", "弾薬", "Ammo", (i) => i.types.includes("ammo") || i.types.includes("ammoBox")],
  ["gun", "武器", "Weapons", (i) => i.types.includes("gun")],
  ["mods", "パーツ", "Weapon parts", (i) => i.types.includes("mods")],
  ["gear", "装備", "Gear", (i) => ["armor", "rig", "helmet", "backpack", "headphones", "wearable", "glasses"].some((t) => i.types.includes(t))],
];
const MAX_ROWS = 200;

type Sort = "best" | "price-desc" | "price-asc" | "slot-desc";
const SORTS: [Sort, string, string][] = [
  ["best", "おすすめ順", "Best match"],
  ["price-desc", "フリマ価格の高い順", "Flea price, high first"],
  ["price-asc", "フリマ価格の安い順", "Flea price, low first"],
  ["slot-desc", "1マスあたりの高い順", "Price per slot, high first"],
];
/** flea market price used for sorting and the list (null = not on the flea market / no price) */
const fleaPrice = (i: ItemInfo) => (i.flea_level === null ? null : i.avg24h ?? i.last_low ?? null);
const perSlot = (i: ItemInfo) => {
  const p = fleaPrice(i);
  return p === null ? null : p / Math.max(1, i.slots || 1);
};
/** sort key of a price order; items without a price go last in both directions */
function byPrice(rows: ItemInfo[], key: (i: ItemInfo) => number | null, desc: boolean): ItemInfo[] {
  return [...rows].sort((a, b) => {
    const x = key(a), y = key(b);
    if (x === null || y === null) return x === null ? (y === null ? 0 : 1) : -1;
    return desc ? y - x : x - y;
  });
}

const CURRENCY: Record<string, string> = { RUB: "₽", USD: "$", EUR: "€" };
/** "36,739₽", "$123" */
function money(n: number | null | undefined, currency = "RUB"): string {
  if (n === null || n === undefined) return "–";
  const v = Math.round(n).toLocaleString("en-US");
  return currency === "RUB" ? `${v}₽` : `${CURRENCY[currency] ?? currency + " "}${v}`;
}

function duration(sec: number, ja: boolean): string {
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  if (ja) return h ? `${h}時間${m ? `${m}分` : ""}` : `${m}分`;
  return h ? `${h}h${m ? ` ${m}m` : ""}` : `${m}m`;
}

/** shown name: Japanese in Japanese mode when there is one */
const shownName = (i: ItemInfo, ja: boolean) => (ja && i.name_ja ? i.name_ja : i.name);

function score(q: string, i: ItemInfo): number {
  const s = Math.max(fuzzyScore(q, i.name), fuzzyScore(q, i.short) * 0.95);
  if (s > 0) return s;
  return i.name_ja && i.name_ja.includes(q.trim()) ? 900 : 0;
}

/** what a trader's loyalty level needs, for the tooltip of "LL2" */
function levelHint(traders: TraderInfo[], trader: string, level: number, tr: (ja: string, en: string) => string): string {
  const l = traders.find((t) => t.name === trader)?.levels.find((x) => x.level === level);
  if (!l || level <= 1) return tr(`${trader} の信頼度 ${level}`, `${trader} loyalty level ${level}`);
  return tr(
    `${trader} の信頼度 ${level}: プレイヤーレベル ${l.player_level} / 評価 ${l.reputation} / 取引額 ${money(l.commerce)}`,
    `${trader} loyalty level ${level}: player level ${l.player_level} / reputation ${l.reputation} / spent ${money(l.commerce)}`,
  );
}

export default function ItemSearch({
  db, data, selected, onSelect, onOpenTab, onTask, onSync, syncing, onRefreshPrices, refreshing,
}: {
  /** undefined = loading, null = not synced yet */
  db: ItemDb | null | undefined;
  data: WikiData;
  selected: string | null;
  onSelect: (id: string) => void;
  onOpenTab: (tab: ItemsTab, name: string) => void;
  onTask: (id: string) => void;
  onSync: () => void;
  syncing: boolean;
  onRefreshPrices: () => void;
  refreshing: boolean;
}) {
  const { lang, tr } = useI18n();
  const ja = lang === "ja";
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState("all");
  const [sort, setSort] = useState<Sort>("best");
  const q = useDeferredValue(query);

  const byId = useMemo(() => new Map((db?.items ?? []).map((i) => [i.id, i])), [db]);
  const rows = useMemo(() => {
    if (!db) return [];
    const keep = CATEGORIES.find(([k]) => k === cat)?.[3] ?? (() => true);
    let found: ItemInfo[];
    if (!q.trim()) {
      // nothing typed: list a category, or everything when sorted by price
      found = cat === "all" && sort === "best" ? [] : db.items.filter(keep);
    } else {
      const out: [number, ItemInfo][] = [];
      for (const i of db.items) {
        if (!keep(i)) continue;
        const s = score(q, i);
        if (s > 0) out.push([s, i]);
      }
      found = out.sort((a, b) => b[0] - a[0]).map(([, i]) => i);
    }
    if (sort === "price-desc" || sort === "price-asc") return byPrice(found, fleaPrice, sort === "price-desc");
    if (sort === "slot-desc") return byPrice(found, perSlot, true);
    return found;
  }, [db, q, cat, sort]);

  if (db === undefined) return <p className="muted pad">{tr("読み込み中…", "Loading…")}</p>;
  if (db === null) {
    return (
      <div className="empty-note">
        <p>
          {tr(
            "アイテムのデータがまだありません。同期すると、tarkov.dev からアイテムの買える場所・相場・クラフトなどを取得します。",
            "No item data yet. A sync downloads where to buy items, prices, crafts and more from tarkov.dev.",
          )}
        </p>
        <button className="primary" disabled={syncing} onClick={onSync}>{syncing ? tr("同期中…", "Syncing…") : tr("今すぐ同期", "Sync now")}</button>
      </div>
    );
  }

  const current = selected ? byId.get(selected) : undefined;
  return (
    <div className="split item-search">
      <section className="list-pane">
        <div className="filters">
          <input type="search" value={query} placeholder={tr("検索", "Search")} aria-label={tr("アイテムを検索", "Search items")} onChange={(e) => setQuery(e.target.value)} />
          <div className="row">
            <select value={cat} aria-label={tr("種類", "Category")} onChange={(e) => setCat(e.target.value)}>
              {CATEGORIES.map(([k, j, e]) => <option key={k} value={k}>{tr(j, e)}</option>)}
            </select>
            <select value={sort} aria-label={tr("並び順", "Sort")} onChange={(e) => setSort(e.target.value as Sort)}>
              {SORTS.map(([k, j, e]) => <option key={k} value={k}>{tr(j, e)}</option>)}
            </select>
          </div>
          <div className="price-line">
            <span className="muted small">
              {tr("フリマ価格", "Flea prices")}: {relativeTime(db.prices_at || data.last_sync, lang)}
            </span>
            <button className="small-btn" disabled={refreshing || syncing} onClick={onRefreshPrices}>
              <Icon name="sync" /> {refreshing ? tr("更新中…", "Updating…") : tr("価格を更新", "Update prices")}
            </button>
          </div>
        </div>
        {rows.length === 0 ? (
          <div className="empty-note muted">
            {q.trim() || cat !== "all"
              ? tr("一致するアイテムがありません", "No matching items")
              : tr(
                  `${db.items.length.toLocaleString()} 件のアイテムから、日本語名・英語名・略称で探せます。`,
                  `Search ${db.items.length.toLocaleString()} items by name or short name.`,
                )}
          </div>
        ) : (
          <ul className="task-list">
            {rows.slice(0, MAX_ROWS).map((i) => (
              <li key={i.id} className={`task-item ${current?.id === i.id ? "sel" : ""}`}>
                <button className="task-row item-row" onClick={() => onSelect(i.id)}>
                  <UrlIcon src={i.icon} size={40} />
                  <span className="main">
                    <span className="title">{shownName(i, ja)}</span>
                    <span className="meta">
                      {i.short}
                      {" · "}
                      {i.flea_level === null
                        ? tr("フリマ不可", "Not on flea")
                        : sort === "slot-desc"
                          ? `${money(perSlot(i))}/${tr("マス", "slot")}`
                          : money(fleaPrice(i))}
                    </span>
                  </span>
                </button>
              </li>
            ))}
            {rows.length > MAX_ROWS && (
              <li className="muted small pad-s">
                {tr(`ほか ${rows.length - MAX_ROWS} 件(検索語を足して絞り込んでください)`, `${rows.length - MAX_ROWS} more (narrow the search)`)}
              </li>
            )}
          </ul>
        )}
      </section>
      <section className="detail-pane">
        {current ? (
          <ItemDetail key={current.id} it={current} db={db} byId={byId} data={data} onSelect={onSelect} onOpenTab={onOpenTab} onTask={onTask} />
        ) : (
          <p className="muted pad">{tr("左の一覧からアイテムを選んでください。", "Pick an item on the left.")}</p>
        )}
      </section>
    </div>
  );
}

/** Flea market box of the detail: level, prices, 24h range, 48h change, offers, per slot. */
function FleaFact({ it }: { it: ItemInfo }) {
  const { lang, tr } = useI18n();
  if (it.flea_level === null) {
    return (
      <div className="fact wide">
        <div className="fact-label">{tr("フリーマーケット", "Flea market")}</div>
        <div className="fact-value bad">{tr("購入できません", "Cannot be bought")}</div>
      </div>
    );
  }
  const slots = Math.max(1, it.slots || 1);
  const price = fleaPrice(it);
  const change = it.change48h;
  const updated = it.price_updated ? Date.parse(it.price_updated) / 1000 : NaN;
  const rows: [string, ReactNode][] = [
    [tr("24時間平均", "24h average"), <b>{money(it.avg24h)}</b>],
    [tr("最安(直近)", "Lowest now"), <b>{money(it.last_low)}</b>],
  ];
  if (it.low24h || it.high24h) rows.push([tr("24時間の幅", "24h range"), <>{money(it.low24h)} 〜 {money(it.high24h)}</>]);
  if (change !== null && change !== undefined) {
    rows.push([
      tr("48時間の値動き", "48h change"),
      <span className={change > 0 ? "good" : change < 0 ? "bad" : ""}>
        {change > 0 ? "▲ +" : change < 0 ? "▼ " : "± "}
        {change.toFixed(1)}%
      </span>,
    ]);
  }
  if (it.offers !== null && it.offers !== undefined) rows.push([tr("出品数", "Offers"), tr(`${it.offers.toLocaleString()} 件`, it.offers.toLocaleString())]);
  if (slots > 1 && price !== null) rows.push([tr(`1マスあたり(${slots}マス)`, `Per slot (${slots} slots)`), money(price / slots)]);
  if (!Number.isNaN(updated)) rows.push([tr("価格の更新", "Price updated"), relativeTime(updated, lang)]);
  return (
    <div className="fact wide">
      <div className="fact-label">{tr("フリーマーケット", "Flea market")}</div>
      <div className="fact-value">{tr(`レベル ${it.flea_level} から購入できます`, `Buyable from level ${it.flea_level}`)}</div>
      {price === null ? (
        <div className="fact-sub">{tr("価格のデータがありません", "No price data")}</div>
      ) : (
        <dl className="kv">
          {rows.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

/** "Salewa ×2" chips of a barter or craft; click opens that item */
function Ingredients({ list, byId, onSelect }: { list: ItemCount[] | string[]; byId: Map<string, ItemInfo>; onSelect: (id: string) => void }) {
  const { lang } = useI18n();
  return (
    <span className="ingredients">
      {list.map((x) => {
        const { id, count } = typeof x === "string" ? { id: x, count: 0 } : x;
        const i = byId.get(id);
        return (
          <button key={id} className="ingredient" disabled={!i} title={i?.name} onClick={() => onSelect(id)}>
            <UrlIcon src={i?.icon} size={28} />
            <span>{i ? shownName(i, lang === "ja") : id}</span>
            {count > 0 && <b>×{count}</b>}
          </button>
        );
      })}
    </span>
  );
}

function Section({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <>
      <h3>
        {title} <span className="muted">({count})</span>
      </h3>
      {children}
    </>
  );
}

function ItemDetail({
  it, db, byId, data, onSelect, onOpenTab, onTask,
}: {
  it: ItemInfo;
  db: ItemDb;
  byId: Map<string, ItemInfo>;
  data: WikiData;
  onSelect: (id: string) => void;
  onOpenTab: (tab: ItemsTab, name: string) => void;
  onTask: (id: string) => void;
}) {
  const { lang, tr } = useI18n();
  const ja = lang === "ja";
  const name = shownName(it, ja);
  const taskByTitle = useMemo(() => new Map<string, Quest>(data.tasks.map((t) => [t.title.toLowerCase(), t])), [data.tasks]);
  const taskLink = (title: string) => {
    const t = taskByTitle.get(title.toLowerCase());
    return t ? (
      <button className="title-link" title={tr("タスクを開く", "Open the task")} onClick={() => onTask(t.id)}>{title}</button>
    ) : (
      <span>{title}</span>
    );
  };
  // the same item in the wiki tables (ammo / provisions / medical): their stats are there
  const wikiTitle = it.wiki ? decodeURIComponent(it.wiki.split("/wiki/")[1] ?? "").replace(/_/g, " ") : "";
  const table: [ItemsTab, string, string] | null = data.ammo.some((a) => a.name === wikiTitle || a.name === it.name)
    ? ["ammo", "弾薬の表で見る", "Show in the ammo table"]
    : data.provisions.some((a) => a.name === wikiTitle || a.name === it.name)
      ? ["food", "食料の表で見る", "Show in the provisions table"]
      : data.medical.some((a) => a.name === wikiTitle || a.name === it.name)
        ? ["medical", "医薬品の表で見る", "Show in the medical table"]
        : null;
  const buy = it.buy ?? [];
  const barters = it.barters ?? [];
  const crafts = it.crafts ?? [];
  const tasks = it.tasks ?? [];
  // "one of several" objectives also accept other items, so they are not added to the total
  const taskTotal = tasks.filter((t) => !t.any).reduce((n, t) => n + t.count, 0);
  const firTotal = tasks.filter((t) => !t.any && t.fir).reduce((n, t) => n + t.count, 0);

  return (
    <div className="detail item-detail">
      <div className="detail-head">
        <UrlIcon src={it.icon} size={64} alt={it.name} />
        <div className="detail-title">
          <h2>{name}</h2>
          <div className="meta-line">
            <span>{it.short}</span>
            {name !== it.name && <span>{it.name}</span>}
          </div>
        </div>
        <div className="detail-tools">
          {table && <button className="small-btn" onClick={() => onOpenTab(table[0], wikiTitle || it.name)}>{tr(table[1], table[2])}</button>}
          {it.wiki && <button className="small-btn" title={it.wiki} onClick={() => openUrl(it.wiki!).catch(() => {})}>Wiki ↗</button>}
        </div>
      </div>

      <div className="facts">
        <FleaFact it={it} />
        <div className="fact">
          <div className="fact-label">{tr("一番高く売れるトレーダー", "Best trader to sell to")}</div>
          {it.sell ? (
            <div className="fact-value trader-line">
              <TraderAvatar name={it.sell.trader} size={24} /> {it.sell.trader} <b>{money(it.sell.price_rub)}</b>
            </div>
          ) : (
            <div className="fact-value muted">{tr("売れません", "Cannot be sold")}</div>
          )}
        </div>
        <div className="fact">
          <div className="fact-label">{tr("タスクで使う", "Used in tasks")}</div>
          <div className="fact-value">{tasks.length ? tr(`${tasks.length} タスク`, `${tasks.length} tasks`) : tr("なし", "None")}</div>
          {taskTotal > 0 && (
            <div className="fact-sub">
              {tr(`このアイテム指定で合計 ${taskTotal} 個(うちレイド内入手 ${firTotal} 個)`, `${taskTotal} of this exact item (${firTotal} found in raid)`)}
            </div>
          )}
        </div>
      </div>

      <Section title={tr("トレーダーから購入", "Buy from traders")} count={buy.length}>
        {buy.length === 0 ? (
          <p className="muted">{tr("トレーダーからは買えません。", "No trader sells it.")}</p>
        ) : (
          <table className="grid small">
            <thead>
              <tr>
                <th>{tr("トレーダー", "Trader")}</th>
                <th>{tr("信頼度", "Loyalty")}</th>
                <th>{tr("解放条件", "Unlocked by")}</th>
                <th className="num">{tr("価格", "Price")}</th>
                <th className="num">{tr("購入上限", "Limit")}</th>
              </tr>
            </thead>
            <tbody>
              {buy.map((b, i) => (
                <tr key={i}>
                  <td><span className="trader-line"><TraderAvatar name={b.trader} size={24} /> {b.trader}</span></td>
                  <td><span className="ll" title={levelHint(db.traders, b.trader, b.level, tr)}>LL{b.level}</span></td>
                  <td>{b.task ? <>{tr("タスク", "Task")} {taskLink(b.task)}</> : <span className="muted">–</span>}</td>
                  <td className="num">
                    {money(b.price, b.currency)}
                    {b.currency !== "RUB" && <div className="muted small">≈ {money(b.price_rub)}</div>}
                  </td>
                  <td className="num">{b.limit ?? "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      {barters.length > 0 && (
        <Section title={tr("物々交換", "Barters")} count={barters.length}>
          <ul className="recipes">
            {barters.map((b, i) => (
              <li key={i}>
                <div className="recipe-head">
                  <span className="trader-line"><TraderAvatar name={b.trader} size={24} /> {b.trader}</span>
                  <span className="ll" title={levelHint(db.traders, b.trader, b.level, tr)}>LL{b.level}</span>
                  {b.task && <span>{tr("タスク", "Task")} {taskLink(b.task)}</span>}
                  {b.limit ? <span className="muted">{tr(`上限 ${b.limit}`, `limit ${b.limit}`)}</span> : null}
                  {b.count > 1 && <span className="muted">→ ×{b.count}</span>}
                </div>
                <Ingredients list={b.give} byId={byId} onSelect={onSelect} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      {crafts.length > 0 && (
        <Section title={tr("隠れ家でクラフト", "Hideout crafts")} count={crafts.length}>
          <ul className="recipes">
            {crafts.map((c, i) => (
              <li key={i}>
                <div className="recipe-head">
                  <b>{ja && c.station_ja ? c.station_ja : c.station}</b>
                  <span>{tr(`レベル ${c.level}`, `level ${c.level}`)}</span>
                  <span className="muted">{duration(c.duration, ja)}</span>
                  {c.count > 1 && <span className="muted">→ ×{c.count}</span>}
                </div>
                <Ingredients list={c.give} byId={byId} onSelect={onSelect} />
                {c.tools && c.tools.length > 0 && (
                  <div className="tools">
                    <span className="muted small">{tr("道具(消費しない)", "Tools (kept)")}</span>
                    <Ingredients list={c.tools} byId={byId} onSelect={onSelect} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {tasks.length > 0 && (
        <Section title={tr("タスクで使う", "Used in tasks")} count={tasks.length}>
          <ul className="plain task-uses">
            {tasks.map((t, i) => (
              <li key={i}>
                {taskLink(t.task)}
                <b className="qty">×{t.count}</b>
                <span className="muted">{t.kind === "plant" ? tr("設置する", "place") : tr("渡す", "hand over")}</span>
                {t.fir && <span className="chip fir">{tr("レイド内入手", "Found in raid")}</span>}
                {t.any && <span className="chip" title={tr("ほかのアイテムでも可", "Other items are accepted too")}>{tr("いずれか", "one of several")}</span>}
              </li>
            ))}
          </ul>
        </Section>
      )}
      <p className="muted small source">{tr("データ: tarkov.dev(価格は同期した時点のもの)", "Data: tarkov.dev (prices as of the last sync)")}</p>
    </div>
  );
}
