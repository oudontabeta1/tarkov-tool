import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ItemIcon } from "../components/Icons";
import SortTable, { type Col } from "../components/SortTable";
import WikiLink from "../components/WikiLink";
import type { Ammo, ItemsTab, Medical, Provision, WikiData } from "../types";
import { useI18n, type I18n } from "../i18n";
import { fmt, fuzzyScore } from "../util";

type Tab = ItemsTab;

/** Keep a search box in sync with a query pushed in from outside (e.g. the Ctrl+K palette). */
function useSeededQuery(seed: string) {
  const [query, setQuery] = useState(seed);
  useEffect(() => setQuery(seed), [seed]);
  return [query, setQuery] as const;
}

/** search hits either the English or the shown (Japanese) name */
const nameScore = (q: string, name: string, i: I18n) => {
  const s = fuzzyScore(q, name);
  if (s > 0 || i.lang === "en") return s;
  const ja = i.item(name);
  return ja !== name && q.trim() && ja.includes(q.trim()) ? 900 : 0;
};
/** name cell: shown name, plus the English one under it when they differ */
function NameCell({ name, extra }: { name: string; extra?: ReactNode }) {
  const { item } = useI18n();
  const shown = item(name);
  return (
    <>
      {shown}
      <WikiLink title={name} />
      {extra}
      {shown !== name && <div className="muted small">{name}</div>}
    </>
  );
}

export default function Items({ data, tab, onTab, seed }: { data: WikiData; tab: Tab; onTab: (t: Tab) => void; seed: string }) {
  const { tr } = useI18n();
  return (
    <div className="items">
      <div className="subtabs">
        {([
          ["ammo", `${tr("弾薬", "Ammo")} (${data.ammo.length})`],
          ["food", `${tr("食料・飲料", "Provisions")} (${data.provisions.length})`],
          ["medical", `${tr("医薬品", "Medical")} (${data.medical.length})`],
        ] as [Tab, string][]).map(([k, l]) => (
          <button key={k} className={tab === k ? "active" : ""} onClick={() => onTab(k)}>{l}</button>
        ))}
      </div>
      {tab === "ammo" && <AmmoTab data={data} seed={seed} />}
      {tab === "food" && <FoodTab rows={data.provisions} seed={seed} />}
      {tab === "medical" && <MedicalTab rows={data.medical} seed={seed} />}
    </div>
  );
}

/** green = favourable, red = unfavourable */
const tone = (n: number | null, goodWhen: "pos" | "neg") =>
  n === null || n === 0 ? "" : (n > 0) === (goodWhen === "pos") ? "good" : "bad";
const signed = (n: number | null, goodWhen: "pos" | "neg") => <span className={tone(n, goodWhen)}>{fmt(n, true)}</span>;

function AmmoTab({ data, seed }: { data: WikiData; seed: string }) {
  const [caliber, setCaliber] = useState("");
  const [query, setQuery] = useSeededQuery(seed);
  const [weapon, setWeapon] = useState("");
  const i18n = useI18n();
  const { tr } = i18n;

  const calibers = useMemo(() => [...new Set(data.ammo.map((a) => a.caliber))], [data.ammo]);
  const w = weapon.trim().toLowerCase();
  const matchedWeapons = useMemo(
    () => (w ? data.ammo_weapons.filter((x) => x.weapon.toLowerCase().includes(w)) : []),
    [w, data.ammo_weapons],
  );
  const weaponCalibers = useMemo(() => new Set(matchedWeapons.map((x) => x.caliber)), [matchedWeapons]);

  const rows = useMemo(() => {
    return data.ammo.filter(
      (a) => (!caliber || a.caliber === caliber) && nameScore(query, a.name, i18n) > 0 && (!w || weaponCalibers.has(a.caliber)),
    );
  }, [data.ammo, caliber, query, w, weaponCalibers, i18n]);

  const usedBy = caliber ? data.ammo_weapons.filter((x) => x.caliber === caliber) : [];
  const groups = useMemo(() => {
    const m = new Map<string, string[]>();
    const other = tr("対応武器", "Weapons");
    usedBy.forEach((x) => m.set(x.class ?? other, [...(m.get(x.class ?? other) ?? []), x.weapon]));
    return [...m.entries()];
  }, [usedBy, tr]);

  const cols: Col<Ammo>[] = [
    { key: "icon", label: "", get: () => null, render: (a) => <ItemIcon file={a.icon} size={48} /> },
    {
      key: "name", label: tr("名前", "Name"), get: (a) => i18n.item(a.name),
      render: (a) => (
        <NameCell
          name={a.name}
          extra={<>{a.tracer && <span className="chip">{tr("曳光", "tracer")}</span>}{a.subsonic && <span className="chip">{tr("亜音速", "subsonic")}</span>}</>}
        />
      ),
    },
    { key: "caliber", label: tr("口径", "Caliber"), get: (a) => a.caliber },
    { key: "dmg", label: "DMG", get: (a) => a.dmg, num: true },
    { key: "proj", label: tr("弾数", "Proj."), get: (a) => a.projectiles, num: true },
    { key: "pen", label: tr("貫通", "Pen"), get: (a) => a.pen, num: true },
    { key: "armor", label: tr("ｱｰﾏｰDMG%", "Armor DMG%"), get: (a) => a.armor_dmg, num: true },
    { key: "acc", label: tr("精度", "Acc."), get: (a) => a.accuracy, num: true, render: (a) => signed(a.accuracy, "pos") },
    { key: "rec", label: tr("反動", "Recoil"), get: (a) => a.recoil, num: true, render: (a) => signed(a.recoil, "neg") },
    { key: "lb", label: tr("軽出血", "L.bleed"), get: (a) => a.light_bleed, num: true, render: (a) => signed(a.light_bleed, "pos") },
    { key: "hb", label: tr("重出血", "H.bleed"), get: (a) => a.heavy_bleed, num: true, render: (a) => signed(a.heavy_bleed, "pos") },
    { key: "dur", label: tr("耐久消費", "Dur. burn"), get: (a) => a.dur_burn, num: true, render: (a) => signed(a.dur_burn, "neg") },
    { key: "speed", label: tr("弾速", "Speed"), get: (a) => a.speed, num: true },
    { key: "src", label: tr("入手元", "Source"), get: (a) => a.source || null },
  ];

  return (
    <div className="pad">
      <div className="row">
        <select value={caliber} onChange={(e) => setCaliber(e.target.value)}>
          <option value="">{tr("全口径", "All calibers")}</option>
          {calibers.map((c) => <option key={c}>{c}</option>)}
        </select>
        <input placeholder={tr("弾薬名で検索(あいまい検索可)", "Search ammo (fuzzy)")} value={query} onChange={(e) => setQuery(e.target.value)} />
        <input placeholder={tr("武器名から使える弾薬を探す(例: AK-74)", "Find ammo by weapon (e.g. AK-74)")} value={weapon} onChange={(e) => setWeapon(e.target.value)} />
      </div>
      {matchedWeapons.length > 0 && (
        <p className="muted small">
          {tr("一致した武器", "Matching weapons")}: {matchedWeapons.slice(0, 12).map((x) => `${x.weapon} (${x.caliber})`).join(", ")}
          {matchedWeapons.length > 12 && tr(` ほか${matchedWeapons.length - 12}件`, ` and ${matchedWeapons.length - 12} more`)}
        </p>
      )}
      {groups.length > 0 && (
        <div className="usedby">
          <strong>{tr(`${caliber} を使う武器`, `Weapons using ${caliber}`)}</strong>
          {groups.map(([cls, ws]) => <p key={cls}><span className="muted">{cls}:</span> {ws.join(", ")}</p>)}
        </div>
      )}
      <SortTable rows={rows} cols={cols} rowKey={(a) => `${a.caliber}/${a.name}`} defaultSort={{ key: "pen", desc: true }} />
    </div>
  );
}

function FoodTab({ rows, seed }: { rows: Provision[]; seed: string }) {
  const [query, setQuery] = useSeededQuery(seed);
  const i18n = useI18n();
  const { tr } = i18n;
  const list = useMemo(() => rows.filter((r) => nameScore(query, r.name, i18n) > 0), [rows, query, i18n]);
  const cols: Col<Provision>[] = [
    { key: "icon", label: "", get: () => null, render: (r) => <ItemIcon file={r.icon} size={48} /> },
    { key: "name", label: tr("名前", "Name"), get: (r) => i18n.item(r.name), render: (r) => <NameCell name={r.name} /> },
    { key: "energy", label: tr("エネルギー", "Energy"), get: (r) => r.energy, num: true, render: (r) => signed(r.energy, "pos") },
    { key: "hyd", label: tr("水分", "Hydration"), get: (r) => r.hydration, num: true, render: (r) => signed(r.hydration, "pos") },
    { key: "use", label: tr("使用時間(s)", "Use time (s)"), get: (r) => r.use_time, num: true },
    { key: "buffs", label: tr("バフ", "Buffs"), get: (r) => r.buffs || null, render: (r) => <span className="pre">{r.buffs || "–"}</span> },
    { key: "debuffs", label: tr("デバフ", "Debuffs"), get: (r) => r.debuffs || null, render: (r) => <span className="pre">{r.debuffs || "–"}</span> },
    { key: "barter", label: tr("物々交換", "Barter"), get: (r) => (r.barter ? 1 : 0), render: (r) => (r.barter ? "✔" : "–") },
    { key: "craft", label: tr("クラフト", "Craft"), get: (r) => (r.craft ? 1 : 0), render: (r) => (r.craft ? "✔" : "–") },
    { key: "notes", label: tr("タスクでの用途", "Used in tasks"), get: (r) => r.notes.join(" ") || null, render: (r) => <span className="pre">{r.notes.join("\n") || "–"}</span> },
  ];
  return (
    <div className="pad">
      <div className="row"><input placeholder={tr("名前で検索", "Search by name")} value={query} onChange={(e) => setQuery(e.target.value)} /></div>
      <SortTable rows={list} cols={cols} rowKey={(r) => r.name} defaultSort={{ key: "energy", desc: true }} />
    </div>
  );
}

function MedicalTab({ rows, seed }: { rows: Medical[]; seed: string }) {
  const [query, setQuery] = useSeededQuery(seed);
  const [group, setGroup] = useState("");
  const groups = useMemo(() => [...new Set(rows.map((r) => r.group))], [rows]);
  const i18n = useI18n();
  const { tr } = i18n;
  const list = useMemo(
    () => rows.filter((r) => (!group || r.group === group) && nameScore(query, r.name, i18n) > 0),
    [rows, group, query, i18n],
  );
  const cols: Col<Medical>[] = [
    { key: "icon", label: "", get: () => null, render: (r) => <ItemIcon file={r.icon} size={48} /> },
    { key: "name", label: tr("名前", "Name"), get: (r) => i18n.item(r.name), render: (r) => <NameCell name={r.name} /> },
    { key: "kind", label: tr("種類", "Type"), get: (r) => r.kind || null },
    { key: "use", label: tr("使用時間(s)", "Use time (s)"), get: (r) => r.use_time, num: true },
    { key: "uses", label: tr("使用回数", "Uses"), get: (r) => r.uses, num: true },
    { key: "hp", label: tr("HPプール", "HP pool"), get: (r) => r.hp_pool, num: true },
    { key: "heal", label: tr("最大回復/回", "Max heal/use"), get: (r) => r.max_heal, num: true },
    { key: "buffs", label: tr("効果", "Effects"), get: (r) => r.buffs || null, render: (r) => <span className="pre">{r.buffs || "–"}</span> },
    { key: "debuffs", label: tr("副作用", "Side effects"), get: (r) => r.debuffs || null, render: (r) => <span className="pre">{r.debuffs || "–"}</span> },
  ];
  return (
    <div className="pad">
      <div className="row">
        <select value={group} onChange={(e) => setGroup(e.target.value)}>
          <option value="">{tr("すべて", "All")}</option>
          {groups.map((g) => <option key={g}>{g}</option>)}
        </select>
        <input placeholder={tr("名前で検索", "Search by name")} value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <SortTable rows={list} cols={cols} rowKey={(r) => `${r.group}/${r.name}`} />
    </div>
  );
}
