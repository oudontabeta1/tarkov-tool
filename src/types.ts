// Mirrors the JSON produced by the Rust core (tarkov-core).
export interface Objective {
  text: string;
  kind: string;
  qty: number | null;
  fir: boolean;
  links: string[];
  maps: string[];
}
export interface Rewards {
  exp: number | null;
  roubles: string | null;
  money: string[];
  rep: string[];
  skills: string[];
  unlocks: string[];
  items: { qty: number; name: string }[];
  other: string[];
}
export interface QuestItem {
  item: string;
  amount: number | null;
  requirement: string;
  fir: boolean;
}
export interface Quest {
  id: string;
  title: string;
  trader: string;
  maps: string[];
  loyalty: number | null;
  player_level: number | null;
  previous: string[];
  previous_any: boolean;
  previous_see_requirements: boolean;
  leads_to: string[];
  kappa: string | null;
  req_text: string[];
  req_quests: string[];
  objectives: Objective[];
  rewards: Rewards;
  quest_items: QuestItem[];
}
export interface Ammo {
  caliber: string;
  name: string;
  icon: string | null;
  tracer: boolean;
  subsonic: boolean;
  dmg: number | null;
  pen: number | null;
  armor_dmg: number | null;
  accuracy: number | null;
  recoil: number | null;
  light_bleed: number | null;
  heavy_bleed: number | null;
  dur_burn: number | null;
  heat: number | null;
  speed: number | null;
  projectiles: number | null;
  source: string;
  extra: Record<string, string>;
}
export interface AmmoWeapon {
  caliber: string;
  weapon: string;
  class: string | null;
}
export interface Provision {
  name: string;
  icon: string | null;
  energy: number | null;
  hydration: number | null;
  buffs: string;
  debuffs: string;
  use_time: number | null;
  barter: boolean;
  craft: boolean;
  notes: string[];
}
export interface Medical {
  group: string;
  name: string;
  icon: string | null;
  kind: string;
  buffs: string;
  debuffs: string;
  use_time: number | null;
  uses: number | null;
  hp_pool: number | null;
  max_heal: number | null;
}
export interface Trader {
  name: string;
  icon: string | null;
}
export type Tab = "tasks" | "raid" | "story" | "items" | "settings";
export type MapMode = "planned" | "open" | "all" | "task";
export type ItemsTab = "search" | "ammo" | "food" | "medical";
/** A place in the app; the back/forward history is a stack of these. */
export interface Loc {
  tab: Tab;
  taskId: string | null;
  itemsTab: ItemsTab;
  itemQuery: string;
  /** raid / map screen: wiki map name, which tasks to show, and the focused task */
  map: string;
  mapMode: MapMode;
  mapTask: string | null;
  /** story screen: selected chapter id */
  storyId: string | null;
  /** items search: selected item id (tarkov.dev) */
  itemId: string | null;
}
export interface WikiData {
  tasks: Quest[];
  ammo: Ammo[];
  ammo_weapons: AmmoWeapon[];
  provisions: Provision[];
  medical: Medical[];
  traders: Trader[];
  /** item page title -> icon file (reward / required items of quests) */
  item_icons: Record<string, string>;
  /** icon file name -> thumbnail URL ("" = no such file on the wiki) */
  files: Record<string, string>;
  last_sync: number | null;
  /** wiki quest id -> the game's objective list (tarkov.dev) */
  game_objectives: Record<string, GameObjective[]>;
  /** English item name -> Japanese name (only names that differ) */
  item_ja: Record<string, string>;
  item_names_error: string | null;
  /** main story chapters (wiki), in wiki order */
  story: StoryChapter[];
  item_db_error: string | null;
}

/** One line of a story chapter's objective list. */
export interface StoryStep {
  /** objective = has a check; branch = an ending route; condition = "If …" line; note = remark */
  kind: "objective" | "branch" | "condition" | "note";
  /** progress key (objectives only) */
  key: string;
  depth: number;
  optional: boolean;
  text: string;
  /** endings a branch leads to (Savior, Debtor, Fallen, Survivor) */
  endings: string[];
  maps: string[];
}
export interface StoryChapter {
  id: string;
  title: string;
  /** wiki page title */
  page: string;
  icon: string | null;
  banner: string | null;
  description: string;
  requirements: string[];
  steps: StoryStep[];
  guide: { title: string; text: string }[];
  rewards: string[];
}

// ---- items database (tarkov.dev, per game mode) ----
export interface ItemCount {
  id: string;
  count: number;
}
export interface TraderBuy {
  trader: string;
  level: number;
  price: number;
  currency: string;
  price_rub: number;
  /** English name of the task that unlocks the offer */
  task?: string;
  limit?: number;
}
export interface Barter {
  trader: string;
  level: number;
  task?: string;
  give: ItemCount[];
  count: number;
  limit?: number;
}
export interface Craft {
  station: string;
  station_ja: string;
  level: number;
  /** seconds */
  duration: number;
  give: ItemCount[];
  tools?: string[];
  count: number;
}
export interface TaskUse {
  task: string;
  count: number;
  fir: boolean;
  kind: "give" | "plant";
  /** one of several accepted items */
  any: boolean;
}
export interface ItemInfo {
  id: string;
  name: string;
  name_ja?: string;
  short: string;
  icon: string;
  wiki?: string;
  types: string[];
  /** player level to buy it on the flea market; null = not sold there */
  flea_level: number | null;
  avg24h: number | null;
  /** lowest offer at the last scan */
  last_low: number | null;
  /** lowest / highest offer of the last 24 hours */
  low24h?: number | null;
  high24h?: number | null;
  /** price change over 48 hours, percent */
  change48h?: number | null;
  /** offers at the last scan */
  offers?: number | null;
  /** when tarkov.dev updated the price (ISO 8601) */
  price_updated?: string;
  /** inventory cells; 0 = unknown (data saved before this field existed) */
  slots?: number;
  base_price: number;
  buy?: TraderBuy[];
  sell: { trader: string; price_rub: number } | null;
  barters?: Barter[];
  crafts?: Craft[];
  tasks?: TaskUse[];
}
export interface TraderInfo {
  name: string;
  levels: { level: number; player_level: number; reputation: number; commerce: number }[];
}
export interface ItemDb {
  items: ItemInfo[];
  traders: TraderInfo[];
  flea_level: number;
  /** when the prices were downloaded (Unix seconds; 0 = unknown) */
  prices_at?: number;
}
export interface GameObjective {
  id: string;
  kind: string;
  kind_raw: string;
  /** null = once */
  count: number | null;
  fir: boolean;
  optional: boolean;
  text_en: string;
  text_ja: string;
  maps: string[];
}
export type Status = "todo" | "planned" | "done";
export interface Tag {
  id: number;
  name: string;
  color: string;
}
export interface UserState {
  status: Record<string, Status>;
  tags: Tag[];
  task_tags: Record<string, number[]>;
  /** task id -> objective key (game objective id, or "w<index>") -> count done */
  progress: Record<string, Record<string, number>>;
}
export interface PageIssue {
  title: string;
  status: string;
  message: string | null;
}
export interface SyncProgress {
  phase: string;
  done: number;
  total: number;
  message: string;
}
export interface SyncResult {
  ok: boolean;
  error?: string;
}
export interface IconStats {
  resolved: number;
  missing: number;
  stored: number;
  last_error: string | null;
  missing_samples: string[];
  items_with_icon: number;
  items_without_icon: number;
  item_missing_samples: string[];
}

export type Bounds = [[number, number], [number, number]];
export interface MapInfo {
  name: string;
  slug: string;
  svg: string | null;
  tiles: string | null;
  bounds: Bounds | null;
  svg_bounds: Bounds | null;
  transform: [number, number, number, number] | null;
  rotation: number;
  min_zoom: number;
  max_zoom: number;
}
export interface TaskPoint {
  task_id: string;
  map: string;
  kind: string;
  objective_id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  outline: [number, number][];
}
export interface PointStats {
  tasks_in_api: number;
  tasks_with_points: number;
  points: number;
  unmatched: string[];
}
export interface MapData {
  maps: MapInfo[];
  points: TaskPoint[];
  stats: PointStats | null;
  last_error: string | null;
  /** last error fetching the PvE task data */
  pve_error: string | null;
}

/** progress profile: each keeps its own task states, progress, tags and raid log */
export type Profile = "pvp" | "pve" | "season";
export const PROFILES: Profile[] = ["pvp", "pve", "season"];
