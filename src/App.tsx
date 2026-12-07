import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";
import { DataContext, type DataCtx } from "./context";
import { I18nContext, loadLang, makeI18n, profileLabel, relativeTime, saveLang, syncText, type Lang } from "./i18n";
import type { ItemDb, ItemsTab, Loc, MapData, PageIssue, Profile, Status, SyncProgress, Tab, UserState, WikiData } from "./types";
import Palette from "./components/Palette";
import { Icon } from "./components/Icons";
import { ToastProvider, useToast, type ToastInput } from "./components/Toast";
import Tasks from "./pages/Tasks";
import Raid from "./pages/Raid";
import Story from "./pages/Story";
import Items from "./pages/Items";
import Settings from "./pages/Settings";

export interface Actions {
  setStatus: (id: string, s: Status) => Promise<void>;
  createTag: (name: string, color: string) => Promise<void>;
  deleteTag: (id: number) => Promise<void>;
  toggleTag: (taskId: string, tagId: number) => Promise<void>;
  finishRaid: (map: string, done: string[]) => Promise<void>;
  setProgress: (taskId: string, key: string, count: number) => Promise<void>;
  openMap: (map: string) => void;
}

const TABS: [Tab, string, string][] = [
  ["tasks", "タスク", "Tasks"], ["raid", "レイド・地図", "Raid & map"], ["story", "ストーリー", "Story"], ["items", "アイテム", "Items"], ["settings", "設定", "Settings"],
];
const EMPTY_USER: UserState = { status: {}, tags: [], task_tags: {}, progress: {} };
const DEFAULT_LOC: Loc = {
  tab: "tasks", taskId: null, itemsTab: "search", itemQuery: "", map: "Customs", mapMode: "planned", mapTask: null, storyId: null, itemId: null,
};
const LAST_LOC_KEY = "lastLoc";

/** Turns queued notices into toasts (App itself sits outside the ToastProvider). */
function NoticeBridge({ notices, onDrained }: { notices: ToastInput[]; onDrained: () => void }) {
  const { show } = useToast();
  useEffect(() => {
    if (notices.length === 0) return;
    notices.forEach(show);
    onDrained();
  }, [notices, show, onDrained]);
  return null;
}

/** Where the app was when it was last closed (tab, map, map mode). */
function startLoc(): Loc {
  try {
    const v = JSON.parse(localStorage.getItem(LAST_LOC_KEY) ?? "{}") as Partial<Omit<Loc, "tab">> & { tab?: string };
    // the old "map" tab is part of the raid screen now
    const saved = v.tab === "map" ? "raid" : v.tab;
    const tab = TABS.find(([k]) => k === saved)?.[0] ?? DEFAULT_LOC.tab;
    const map = typeof v.map === "string" && v.map ? v.map : DEFAULT_LOC.map;
    const mapMode = v.mapMode && v.mapMode !== "task" ? v.mapMode : DEFAULT_LOC.mapMode;
    return { ...DEFAULT_LOC, tab, map, mapMode };
  } catch {
    return DEFAULT_LOC;
  }
}
const START = startLoc();
const NO_MAP_DATA: MapData = { maps: [], points: [], stats: null, last_error: null, pve_error: null };

export default function App() {
  const [data, setData] = useState<WikiData | null>(null);
  const [user, setUser] = useState<UserState>(EMPTY_USER);
  const [issues, setIssues] = useState<PageIssue[]>([]);
  const [mapData, setMapData] = useState<MapData>(NO_MAP_DATA);
  const [profile, setProfileState] = useState<Profile>("pvp");
  const [syncing, setSyncing] = useState(false);
  const [progress, setProgress] = useState<SyncProgress | null>(null);
  const [notices, setNotices] = useState<ToastInput[]>([]);
  const notify = useCallback((t: ToastInput) => setNotices((n) => [...n, t]), []);
  const setError = useCallback((text: string) => notify({ text, kind: "error" }), [notify]);
  const drained = useCallback(() => setNotices([]), []);
  const [palette, setPalette] = useState(false);
  /** items database: undefined = not loaded yet (it is large, so it loads on first use), null = not synced */
  const [itemDb, setItemDb] = useState<ItemDb | null | undefined>(undefined);
  const [refreshing, setRefreshing] = useState(false);
  const [lang, setLangState] = useState<Lang>(loadLang);
  const setLang = useCallback((l: Lang) => {
    saveLang(l);
    setLangState(l);
  }, []);
  const i18n = useMemo(() => makeI18n(lang, data?.item_ja ?? {}), [lang, data]);
  const { tr } = i18n;
  const trRef = useRef(tr);
  trRef.current = tr;

  // ---- browser-like history (mouse side buttons, Alt+←/→) ----
  const [nav, setNav] = useState<{ stack: Loc[]; i: number }>({ stack: [START], i: 0 });
  const loc = nav.stack[nav.i];
  useEffect(() => {
    localStorage.setItem(LAST_LOC_KEY, JSON.stringify({ tab: loc.tab, map: loc.map, mapMode: loc.mapMode }));
  }, [loc.tab, loc.map, loc.mapMode]);
  const go = useCallback((patch: Partial<Loc>) => {
    setNav((n) => {
      const cur = n.stack[n.i];
      const next = { ...cur, ...patch };
      if (JSON.stringify(cur) === JSON.stringify(next)) return n;
      const stack = [...n.stack.slice(0, n.i + 1), next].slice(-100);
      return { stack, i: stack.length - 1 };
    });
  }, []);
  const back = useCallback(() => setNav((n) => (n.i > 0 ? { ...n, i: n.i - 1 } : n)), []);
  const forward = useCallback(() => setNav((n) => (n.i < n.stack.length - 1 ? { ...n, i: n.i + 1 } : n)), []);

  useEffect(() => {
    const onMouse = (e: MouseEvent) => {
      if (e.button !== 3 && e.button !== 4) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.type === "mouseup") (e.button === 3 ? back : forward)();
    };
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName ?? "";
      const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette(true);
      } else if (e.key === "/" && !typing) {
        e.preventDefault();
        setPalette(true);
      } else if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && /^[1-9]$/.test(e.key) && Number(e.key) <= TABS.length) {
        // 1-5: switch tabs
        e.preventDefault();
        go({ tab: TABS[Number(e.key) - 1][0] });
      } else if ((e.altKey && e.key === "ArrowLeft") || e.key === "BrowserBack") {
        e.preventDefault();
        back();
      } else if ((e.altKey && e.key === "ArrowRight") || e.key === "BrowserForward") {
        e.preventDefault();
        forward();
      }
    };
    const opts = { capture: true } as const;
    for (const t of ["mousedown", "mouseup", "auxclick"] as const) window.addEventListener(t, onMouse, opts);
    window.addEventListener("keydown", onKey, opts);
    return () => {
      for (const t of ["mousedown", "mouseup", "auxclick"] as const) window.removeEventListener(t, onMouse, opts);
      window.removeEventListener("keydown", onKey, opts);
    };
  }, [back, forward, go]);

  // global hotkey (registered in Rust) brought the window to the front: show the raid screen
  useEffect(() => {
    const un = api.onHotkeyShown(() => go({ tab: "raid" }));
    return () => {
      un.then((f) => f());
    };
  }, [go]);

  // ---- data ----
  const reloadUser = useCallback(async () => {
    try {
      setUser(await api.userState());
    } catch (e) {
      setError(String(e));
    }
  }, [setError]);

  const reload = useCallback(async () => {
    try {
      const [d, u, i, md, p] = await Promise.all([api.wikiData(), api.userState(), api.issues(), api.mapData(), api.profile()]);
      setProfileState(p);
      setData(d);
      setMapData(md);
      setUser(u);
      setIssues(i);
      // after a sync or a profile switch: load the items again the next time they are needed
      setItemDb(undefined);
    } catch (e) {
      setError(String(e));
    }
  }, [setError]);

  useEffect(() => {
    reload();
    const subs = [
      api.onSyncProgress(setProgress),
      api.onSyncFinished((r) => {
        setSyncing(false);
        const t = trRef.current;
        if (r.ok) notify({ text: t("同期が完了しました", "Sync finished") });
        else setError(`${t("同期に失敗しました", "Sync failed")}: ${r.error ?? "unknown"}`);
        reload();
      }),
    ];
    return () => {
      subs.forEach((p) => p.then((un) => un()));
    };
  }, [reload, notify, setError]);

  const wantItems = palette || (loc.tab === "items" && loc.itemsTab === "search");
  useEffect(() => {
    if (!wantItems || itemDb !== undefined) return;
    let live = true;
    api
      .itemDb()
      .then((d) => live && setItemDb(d))
      .catch((e) => {
        setError(String(e));
        if (live) setItemDb(null);
      });
    return () => {
      live = false;
    };
  }, [wantItems, itemDb, setError]);

  const refreshPrices = useCallback(async () => {
    setRefreshing(true);
    try {
      setItemDb(await api.refreshPrices());
      notify({ text: trRef.current("フリマ価格を更新しました", "Flea market prices updated") });
    } catch (e) {
      setError(`${trRef.current("価格を更新できませんでした", "Could not update the prices")}: ${e}`);
    } finally {
      setRefreshing(false);
    }
  }, [notify, setError]);

  const startSync = useCallback(async () => {
    setSyncing(true);
    setProgress(null);
    try {
      await api.startSync();
    } catch (e) {
      setSyncing(false);
      setError(String(e));
    }
  }, [setError]);

  // switching profile changes both the progress and (PvE) the game data: load everything again
  const changeProfile = useCallback(
    async (p: Profile) => {
      try {
        await api.setProfile(p);
        await reload();
        notify({ text: trRef.current(`プロファイルを「${profileLabel(p, "ja")}」に切り替えました`, `Switched to the ${profileLabel(p, "en")} profile`) });
      } catch (e) {
        setError(String(e));
      }
    },
    [reload, notify, setError],
  );
  const resetProfile = useCallback(
    async (p: Profile) => {
      try {
        await api.resetProfile(p);
        if (p === profile) await reloadUser();
        notify({ text: trRef.current(`「${profileLabel(p, "ja")}」の進行をリセットしました`, `Reset the ${profileLabel(p, "en")} profile`) });
      } catch (e) {
        setError(String(e));
      }
    },
    [profile, reloadUser, notify, setError],
  );

  const actions: Actions = {
    setStatus: async (id, s) => {
      setUser((u) => {
        const status = { ...u.status };
        if (s === "todo") delete status[id];
        else status[id] = s;
        return { ...u, status };
      });
      try {
        await api.setStatus(id, s);
      } catch (e) {
        setError(String(e));
        reloadUser();
      }
    },
    createTag: async (name, color) => {
      await api.createTag(name, color);
      await reloadUser();
    },
    deleteTag: async (id) => {
      await api.deleteTag(id);
      await reloadUser();
    },
    toggleTag: async (taskId, tagId) => {
      await api.toggleTaskTag(taskId, tagId);
      await reloadUser();
    },
    finishRaid: async (map, done) => {
      await api.finishRaid(map, done);
      await reloadUser();
    },
    setProgress: async (taskId, key, count) => {
      setUser((u) => {
        const cur = { ...(u.progress[taskId] ?? {}) };
        if (count <= 0) delete cur[key];
        else cur[key] = count;
        const progress = { ...u.progress };
        if (Object.keys(cur).length === 0) delete progress[taskId];
        else progress[taskId] = cur;
        return { ...u, progress };
      });
      try {
        await api.setProgress(taskId, key, count);
      } catch (e) {
        setError(String(e));
        reloadUser();
      }
    },
    openMap: (map) => {
      api.openMap(map).catch((e) => setError(`${tr("マップを開けませんでした", "Could not open the map")}: ${e}`));
    },
  };

  const ctx = useMemo<DataCtx>(() => {
    const nameIcon: Record<string, string> = { ...(data?.item_icons ?? {}) };
    for (const r of [...(data?.ammo ?? []), ...(data?.provisions ?? []), ...(data?.medical ?? [])]) {
      if (r.icon) nameIcon[r.name] = r.icon;
    }
    return { files: data?.files ?? {}, traders: data?.traders ?? [], nameIcon, game: data?.game_objectives ?? {} };
  }, [data]);

  // which quests have map points (and on which maps)
  const pointInfo = useMemo(() => {
    const m: Record<string, { count: number; maps: string[] }> = {};
    for (const p of mapData.points) {
      const e = (m[p.task_id] ??= { count: 0, maps: [] });
      e.count++;
      if (!e.maps.includes(p.map)) e.maps.push(p.map);
    }
    return m;
  }, [mapData.points]);
  const showOnMap = useCallback(
    (id: string) => go({ tab: "raid", map: pointInfo[id]?.maps[0] ?? loc.map, mapMode: "task", mapTask: id }),
    [go, pointInfo, loc.map],
  );

  const empty = data !== null && data.tasks.length === 0;
  const openTask = useCallback((id: string) => go({ tab: "tasks", taskId: id }), [go]);
  const openItem = useCallback((tab: ItemsTab, name: string) => go({ tab: "items", itemsTab: tab, itemQuery: name }), [go]);
  const openItemId = useCallback((id: string) => go({ tab: "items", itemsTab: "search", itemId: id }), [go]);
  const openStory = useCallback((id: string) => go({ tab: "story", storyId: id }), [go]);

  return (
    <I18nContext.Provider value={i18n}>
    <ToastProvider>
    <NoticeBridge notices={notices} onDrained={drained} />
    <DataContext.Provider value={ctx}>
      <div className="app">
        <header className="topbar">
          <h1>Tarkov Helper</h1>
          <div className="histbtns">
            <button title={tr("戻る (マウスの戻るボタン / Alt+←)", "Back (mouse back button / Alt+←)")} disabled={nav.i === 0} onClick={back}>◀</button>
            <button title={tr("進む (マウスの進むボタン / Alt+→)", "Forward (mouse forward button / Alt+→)")} disabled={nav.i >= nav.stack.length - 1} onClick={forward}>▶</button>
          </div>
          <nav>
            {TABS.map(([k, ja, en], i) => (
              <button key={k} className={loc.tab === k ? "active" : ""} title={`${tr(ja, en)} (${tr("キー", "key")} ${i + 1})`} onClick={() => go({ tab: k })}>
                {tr(ja, en)}
              </button>
            ))}
          </nav>
          <button className="searchbtn" onClick={() => setPalette(true)}><Icon name="search" /> {tr("検索", "Search")} <kbd>Ctrl+K</kbd></button>
          <div className="spacer" />
          <button
            className={`profile-chip p-${profile}`}
            title={tr("プロファイル(クリックで設定画面へ)", "Profile (click for Settings)")}
            onClick={() => go({ tab: "settings" })}
          >
            {profileLabel(profile, lang)}
          </button>
          <button
            className={`sync-chip ${syncing ? "busy" : ""}`}
            title={tr("同期の状態(クリックで設定画面へ)", "Sync status (click for Settings)")}
            onClick={() => go({ tab: "settings" })}
          >
            {syncing
              ? progress
                ? <><Icon name="sync" /> {syncText(progress.phase, lang)}{progress.total ? ` ${progress.done}/${progress.total}` : ""}</>
                : <><Icon name="sync" /> {tr("同期を開始中…", "Starting sync…")}</>
              : `${tr("最終同期", "Synced")}: ${relativeTime(data?.last_sync ?? null, lang)}`}
          </button>
        </header>

        {empty && !syncing && (
          <div className="banner info">
            {tr(
              "データがまだありません。「Wikiから同期」を押すと、タスク・弾薬・食料・医薬品とアイコンを取得します(初回は1〜2分かかります)。",
              "No data yet. Press “Sync from wiki” to download tasks, ammo, provisions, medical items and icons (the first sync takes 1–2 minutes).",
            )}
            <button className="primary" onClick={startSync}>{tr("Wikiから同期", "Sync from wiki")}</button>
          </div>
        )}

        <main>
          {!data ? (
            <p className="muted pad">{tr("読み込み中…", "Loading…")}</p>
          ) : (
            <>
              <div className="page" hidden={loc.tab !== "tasks"}>
                <Tasks tasks={data.tasks} user={user} actions={actions} selected={loc.taskId} onSelect={openTask} pointInfo={pointInfo} onShowOnMap={showOnMap} />
              </div>
              <div className="page" hidden={loc.tab !== "raid"}>
                <Raid
                  tasks={data.tasks}
                  user={user}
                  mapData={mapData}
                  actions={actions}
                  map={loc.map}
                  mode={loc.mapMode}
                  focus={loc.mapTask}
                  onChange={go}
                  onOpen={openTask}
                  active={loc.tab === "raid"}
                />
              </div>
              <div className="page" hidden={loc.tab !== "story"}>
                <Story chapters={data.story} user={user} actions={actions} selected={loc.storyId} onSelect={openStory} />
              </div>
              <div className="page" hidden={loc.tab !== "items"}>
                <Items
                  data={data}
                  tab={loc.itemsTab}
                  onTab={(t) => go({ itemsTab: t })}
                  seed={loc.itemQuery}
                  itemDb={itemDb}
                  itemId={loc.itemId}
                  onItem={openItemId}
                  onOpenTab={openItem}
                  onTask={openTask}
                  onSync={startSync}
                  syncing={syncing}
                  onRefreshPrices={refreshPrices}
                  refreshing={refreshing}
                />
              </div>
              <div className="page" hidden={loc.tab !== "settings"}>
                <Settings lang={lang} onLang={setLang} profile={profile} onProfile={changeProfile} onResetProfile={resetProfile} user={user} actions={actions} data={data} mapData={mapData} issues={issues} syncing={syncing} progress={progress} onSync={startSync} />
              </div>
            </>
          )}
        </main>

        {palette && data && (
          <Palette data={data} itemDb={itemDb ?? null} onTask={openTask} onItem={openItem} onItemId={openItemId} onStory={openStory} onClose={() => setPalette(false)} />
        )}
      </div>
    </DataContext.Provider>
    </ToastProvider>
    </I18nContext.Provider>
  );
}
