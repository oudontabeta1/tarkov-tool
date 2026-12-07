import { useEffect, useState, type KeyboardEvent } from "react";
import { api } from "../api";
import type { Actions } from "../App";
import { dateLabel, profileLabel, syncText, useI18n, type Lang } from "../i18n";
import { PROFILES, type IconStats, type MapData, type PageIssue, type Profile, type SyncProgress, type UserState, type WikiData } from "../types";

/** "Ctrl+Shift+T" style name of a key press, or null while only modifiers are held. */
function comboOf(e: KeyboardEvent): string | null {
  if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) return null;
  const parts: string[] = [];
  if (e.ctrlKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  if (e.metaKey) parts.push("Super");
  const c = e.code;
  parts.push(c.startsWith("Key") ? c.slice(3) : c.startsWith("Digit") ? c.slice(5) : c);
  return parts.join("+");
}

function HotkeySetting() {
  const { tr } = useI18n();
  const [key, setKey] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    api.hotkey().then(setKey).catch(() => {});
  }, []);
  const apply = async (k: string) => {
    try {
      await api.setHotkey(k);
      setKey(k);
      setMsg({ ok: true, text: k ? tr(`「${k}」を登録しました`, `Registered “${k}”`) : tr("ホットキーを無効にしました", "Hotkey disabled") });
    } catch (e) {
      setMsg({ ok: false, text: String(e) });
      api.hotkey().then(setKey).catch(() => {});
    }
  };
  return (
    <>
      <h3>{tr("ホットキー(ゲーム中に呼び出す)", "Hotkey (call up the app while playing)")}</h3>
      <p className="muted small">
        {tr(
          "ゲームをプレイ中でも、このキーでアプリを前面に出してレイド画面を開きます。アプリが前面にあるときに押すと最小化してゲームに戻ります。ゲームは「ボーダーレスウィンドウ」での使用をおすすめします。",
          "Brings the app to the front on the Raid screen, even while the game has focus. Pressing it while the app is in front minimizes it and returns to the game. Running the game in borderless window mode is recommended.",
        )}
      </p>
      <div className="row">
        <input
          className="hotkey-input"
          readOnly
          value={key}
          placeholder={tr("(無効)", "(disabled)")}
          title={tr("ここをクリックしてから、登録したいキーの組み合わせを押してください", "Click here, then press the key combination to use")}
          onKeyDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const k = comboOf(e);
            if (k) apply(k);
          }}
        />
        <button onClick={() => apply("Ctrl+Shift+T")}>{tr("既定に戻す", "Reset to default")}</button>
        <button onClick={() => apply("")}>{tr("無効にする", "Disable")}</button>
      </div>
      <p className="muted small">
        {tr(
          "入力欄をクリックしてから、キーの組み合わせ(例: Ctrl+Shift+T、F9)を押すと登録されます。",
          "Click the field, then press a key combination (e.g. Ctrl+Shift+T, F9) to register it.",
        )}
      </p>
      {msg && <p className={`small ${msg.ok ? "good" : "bad"}`}>{msg.text}</p>}
    </>
  );
}

/** Progress profiles: pick one, or reset one (any of them, after a confirmation). */
function ProfileSetting({ profile, onProfile, onReset }: { profile: Profile; onProfile: (p: Profile) => void; onReset: (p: Profile) => void }) {
  const { lang, tr } = useI18n();
  return (
    <>
      <h3>{tr("プロファイル", "Profile")}</h3>
      <p className="muted small">
        {tr(
          "タスクの状態・目標の進捗・タグ・レイド記録を、プロファイルごとに別々に保存します。PvE では、目標の必要数や地図の地点も PvE 版のデータを使います。",
          "Task states, objective progress, tags and the raid log are kept separately per profile. PvE also uses the PvE game data for objective counts and map points.",
        )}
      </p>
      <ul className="profile-list">
        {PROFILES.map((p) => (
          <li key={p} className={p === profile ? "on" : ""}>
            <label>
              <input type="radio" name="profile" checked={p === profile} onChange={() => onProfile(p)} />
              {profileLabel(p, lang)}
              {p === profile && <span className="muted small">{tr("使用中", "in use")}</span>}
            </label>
            <button
              className="small-btn danger"
              onClick={() =>
                confirm(
                  tr(
                    `「${profileLabel(p, lang)}」の進行をリセットしますか?\nタスクの状態・目標の進捗・タグ・レイド記録が消えます。元に戻せません。`,
                    `Reset the ${profileLabel(p, lang)} profile?\nTask states, objective progress, tags and the raid log are deleted. This cannot be undone.`,
                  ),
                ) && onReset(p)
              }
            >
              {tr("リセット", "Reset")}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Tags: name, colour, how many tasks use it, delete. */
function TagManager({ user, actions }: { user: UserState; actions: Actions }) {
  const { tr } = useI18n();
  const uses = (id: number) => Object.values(user.task_tags).filter((ids) => ids.includes(id)).length;
  return (
    <>
      <h3>{tr("タグの管理", "Tags")}</h3>
      {user.tags.length === 0 ? (
        <p className="muted small">{tr("タグはまだありません。タスク詳細の「+ 新しいタグ」から作れます。", "No tags yet. Create one with “+ New tag” in a task's details.")}</p>
      ) : (
        <ul className="tag-admin">
          {user.tags.map((g) => (
            <li key={g.id}>
              <span className="chip tag" style={{ ["--tag" as string]: g.color }}>{g.name}</span>
              <span className="muted small">{tr(`${uses(g.id)} 件のタスク`, `${uses(g.id)} tasks`)}</span>
              <button
                className="small-btn danger"
                onClick={() => confirm(tr(`タグ「${g.name}」を削除しますか?(タスクからも外れます)`, `Delete the tag “${g.name}”? It is removed from its tasks too.`)) && actions.deleteTag(g.id)}
              >
                {tr("削除", "Delete")}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function Settings({
  lang, onLang, profile, onProfile, onResetProfile, user, actions, data, mapData, issues, syncing, progress, onSync,
}: {
  lang: Lang;
  onLang: (l: Lang) => void;
  profile: Profile;
  onProfile: (p: Profile) => void;
  onResetProfile: (p: Profile) => void;
  user: UserState;
  actions: Actions;
  data: WikiData;
  mapData: MapData;
  issues: PageIssue[];
  syncing: boolean;
  progress: SyncProgress | null;
  onSync: () => void;
}) {
  const { tr } = useI18n();
  const [contact, setContact] = useState("");
  const [saved, setSaved] = useState(false);
  const [icons, setIcons] = useState<IconStats | null>(null);

  useEffect(() => {
    api.contact().then(setContact).catch(() => {});
  }, []);
  useEffect(() => {
    if (!syncing) api.iconStats().then(setIcons).catch(() => {});
  }, [syncing, data.last_sync]);

  const save = async () => {
    await api.setContact(contact);
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  };
  const pct = progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : null;
  const gameTasks = Object.keys(data.game_objectives).length;
  const jaNames = Object.keys(data.item_ja).length;

  return (
    <div className="settings pad">
      <ProfileSetting profile={profile} onProfile={onProfile} onReset={onResetProfile} />

      <h3>言語 / Language</h3>
      <div className="row">
        <select value={lang} onChange={(e) => onLang(e.target.value as Lang)}>
          <option value="ja">日本語</option>
          <option value="en">English</option>
        </select>
      </div>
      <p className="muted small">
        {tr(
          `目標の文章とアイテム名を日本語で表示します(ゲームデータ: tarkov.dev)。タスク名・トレーダー名・マップ名は、ゲームと同じく英語のままです。日本語訳がない目標やアイテムは英語で表示されます。目標を持つタスク ${gameTasks}件 / アイテムの日本語名 ${jaNames}件`,
          `Objective text and item names come from the game data (tarkov.dev). Task, trader and map names are the same in both languages. Tasks with game objectives: ${gameTasks}`,
        )}
      </p>
      {gameTasks === 0 && data.last_sync && (
        <p className="bad small">
          {tr("目標・日本語名のデータがまだありません。「今すぐ同期」を実行してください。", "No game objective data yet. Run “Sync now”.")}
        </p>
      )}
      {data.item_names_error && <p className="bad small">{tr("日本語名の取得エラー", "Error fetching Japanese names")}: {data.item_names_error}</p>}

      <h3>{tr("Wikiとの同期", "Sync with the wiki")}</h3>
      <p>
        {tr(
          `最終同期: ${dateLabel(data.last_sync, lang)} / タスク ${data.tasks.length}件・ストーリー ${data.story.length}章・弾薬 ${data.ammo.length}件・食料 ${data.provisions.length}件・医薬品 ${data.medical.length}件`,
          `Last sync: ${dateLabel(data.last_sync, lang)} / ${data.tasks.length} tasks, ${data.story.length} story chapters, ${data.ammo.length} ammo, ${data.provisions.length} provisions, ${data.medical.length} medical`,
        )}
      </p>
      <p className="muted small">
        {tr(
          "2回目以降は、更新されたページだけを取得します。Wikiへの負荷を抑えるため、リクエストは1秒間隔で送ります。",
          "After the first sync only changed pages are downloaded. Requests are sent one per second to go easy on the wiki.",
        )}
      </p>
      <button className="primary" disabled={syncing} onClick={onSync}>{syncing ? tr("同期中…", "Syncing…") : tr("今すぐ同期", "Sync now")}</button>
      {syncing && progress && (
        <div className="progress">
          <div className="bar"><div style={{ width: `${pct ?? 5}%` }} /></div>
          <span className="muted small">{syncText(progress.phase, lang)}: {syncText(progress.message, lang)}</span>
        </div>
      )}
      {data.item_db_error && <p className="bad small">{tr("アイテム検索のデータの取得エラー", "Error fetching the item search data")}: {data.item_db_error}</p>}

      <h3>{tr("マップの座標データ(tarkov.dev)", "Map positions (tarkov.dev)")}</h3>
      {mapData.stats ? (
        <>
          <p>
            {tr(
              `座標を持つタスク ${mapData.stats.tasks_with_points}件 / 地点 ${mapData.stats.points}件 / 取得できたマップ設定 ${mapData.maps.length}件(APIのタスク ${mapData.stats.tasks_in_api}件)`,
              `${mapData.stats.tasks_with_points} tasks with positions / ${mapData.stats.points} points / ${mapData.maps.length} maps (${mapData.stats.tasks_in_api} tasks in the API)`,
            )}
          </p>
          {mapData.stats.unmatched.length > 0 && (
            <p className="muted small">{tr("Wikiのタスクと一致しなかった例", "Not matched to wiki tasks")}: {mapData.stats.unmatched.join(", ")}</p>
          )}
        </>
      ) : (
        <p className="muted small">{tr("まだ取得していません。「Wikiから同期」を実行してください。", "Not fetched yet. Run “Sync from wiki”.")}</p>
      )}
      {mapData.last_error && <p className="bad small">{tr("前回の取得エラー", "Last error")}: {mapData.last_error}</p>}
      {mapData.pve_error && <p className="bad small">{tr("PvE データの取得エラー", "Error fetching the PvE data")}: {mapData.pve_error}</p>}

      <h3>{tr("アイコンの状態", "Icons")}</h3>
      {icons ? (
        <>
          <p>
            {tr(
              `Wikiで見つかった画像 ${icons.resolved}件 / 見つからなかった画像 ${icons.missing}件 / このPCに保存済み ${icons.stored}件`,
              `${icons.resolved} images found on the wiki / ${icons.missing} missing / ${icons.stored} saved on this PC`,
            )}
          </p>
          <p>
            {tr(
              `タスクの報酬・必要アイテム: アイコンあり ${icons.items_with_icon}件 / アイコンなし ${icons.items_without_icon}件`,
              `Task reward / required items: ${icons.items_with_icon} with icon / ${icons.items_without_icon} without`,
            )}
          </p>
          {icons.item_missing_samples.length > 0 && (
            <p className="muted small">{tr("アイコンが見つからなかったアイテムの例", "Items without an icon")}: {icons.item_missing_samples.join(", ")}</p>
          )}
          {icons.last_error && <p className="bad small">{tr("保存に失敗した画像があります", "Some images could not be saved")}: {icons.last_error}</p>}
          {icons.missing_samples.length > 0 && <p className="muted small">{tr("見つからなかった例", "Missing")}: {icons.missing_samples.join(", ")}</p>}
          {icons.resolved === 0 && data.last_sync && (
            <p className="bad small">
              {tr("アイコンのURLを1件も取得できていません。この画面のスクリーンショットを共有してください。", "No icon URL could be resolved. Please share a screenshot of this screen.")}
            </p>
          )}
        </>
      ) : (
        <p className="muted small">{tr("確認中…", "Checking…")}</p>
      )}

      <HotkeySetting />

      <TagManager user={user} actions={actions} />

      <h3>{tr("連絡先(任意)", "Contact (optional)")}</h3>
      <p className="muted small">
        {tr(
          "Wikiへのアクセス時に User-Agent へ含める、メールアドレスやGitHubのURLなどです。サーバー管理者が問題に気づいた際の連絡用で、他には使いません。",
          "An e-mail address or GitHub URL sent in the User-Agent when accessing the wiki, so the server admins can reach you if something goes wrong. Used for nothing else.",
        )}
      </p>
      <div className="row">
        <input value={contact} placeholder="you@example.com" onChange={(e) => setContact(e.target.value)} />
        <button onClick={save}>{saved ? tr("保存しました", "Saved") : tr("保存", "Save")}</button>
      </div>

      <h3>{tr(`取得に問題があったページ(${issues.length})`, `Pages with problems (${issues.length})`)}</h3>
      {issues.length === 0 ? (
        <p className="muted small">{tr("問題はありません。", "No problems.")}</p>
      ) : (
        <table className="grid small">
          <thead><tr><th>{tr("ページ", "Page")}</th><th>{tr("状態", "Status")}</th><th>{tr("内容", "Message")}</th></tr></thead>
          <tbody>
            {issues.map((i) => (
              <tr key={i.title}><td>{i.title}</td><td>{i.status}</td><td>{i.message ?? ""}</td></tr>
            ))}
          </tbody>
        </table>
      )}

      <h3>{tr("ライセンス・出典", "License and sources")}</h3>
      <p className="small">
        {tr(
          "タスク・アイテムのデータは「Escape from Tarkov Wiki」(escapefromtarkov.fandom.com)の内容を元にしており、Creative Commons Attribution-ShareAlike (CC BY-SA) のもとで提供されています。目標の文章・アイテムの日本語名・地点データは tarkov.dev のデータを使用しています。UIフォントは Rajdhani(Indian Type Foundry、SIL Open Font License 1.1)です。非公式のファンツールで、Battlestate Games とは関係ありません。",
          "Task and item data is based on the Escape from Tarkov Wiki (escapefromtarkov.fandom.com), available under Creative Commons Attribution-ShareAlike (CC BY-SA). Objective text, Japanese item names and positions come from tarkov.dev. UI font: Rajdhani (Indian Type Foundry, SIL Open Font License 1.1). Unofficial fan tool, not affiliated with Battlestate Games.",
        )}
      </p>
    </div>
  );
}
