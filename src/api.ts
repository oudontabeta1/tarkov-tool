import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { IconStats, ItemDb, MapData, PageIssue, Profile, Status, SyncProgress, SyncResult, UserState, WikiData } from "./types";

export const api = {
  wikiData: () => invoke<WikiData>("get_wiki_data"),
  mapData: () => invoke<MapData>("get_map_data"),
  itemDb: () => invoke<ItemDb | null>("get_item_db"),
  refreshPrices: () => invoke<ItemDb>("refresh_prices"),
  iconStats: () => invoke<IconStats>("get_icon_stats"),
  userState: () => invoke<UserState>("get_user_state"),
  issues: () => invoke<PageIssue[]>("get_issues"),
  setStatus: (taskId: string, status: Status) => invoke<void>("set_task_status", { taskId, status }),
  createTag: (name: string, color: string) => invoke<void>("create_tag", { name, color }),
  deleteTag: (id: number) => invoke<void>("delete_tag", { id }),
  toggleTaskTag: (taskId: string, tagId: number) => invoke<void>("toggle_task_tag", { taskId, tagId }),
  finishRaid: (map: string, done: string[]) => invoke<void>("finish_raid", { map, done }),
  setProgress: (taskId: string, key: string, count: number) => invoke<void>("set_objective_progress", { taskId, key, count }),
  profile: () => invoke<Profile>("get_profile"),
  setProfile: (profile: Profile) => invoke<void>("set_profile", { profile }),
  resetProfile: (profile: Profile) => invoke<void>("reset_profile", { profile }),
  hotkey: () => invoke<string>("get_hotkey"),
  setHotkey: (key: string) => invoke<void>("set_hotkey", { key }),
  onHotkeyShown: (fn: () => void) => listen("hotkey-shown", () => fn()),
  contact: () => invoke<string>("get_contact"),
  setContact: (contact: string) => invoke<void>("set_contact", { contact }),
  openMap: (map: string) => invoke<void>("open_map", { map }),
  startSync: () => invoke<void>("start_sync"),
  onSyncProgress: (fn: (p: SyncProgress) => void) => listen<SyncProgress>("sync-progress", (e) => fn(e.payload)),
  onSyncFinished: (fn: (r: SyncResult) => void) => listen<SyncResult>("sync-finished", (e) => fn(e.payload)),
};
