/**
 * Japanese for English text that has no official translation: quest objectives that tarkov.dev
 * has not translated, and the wiki's item effect / note / source texts.
 *
 * Rule based: known sentence patterns are rewritten, proper nouns (maps, bosses, places) stay in
 * English like in the Japanese game client, and item names go through `item` (English -> Japanese).
 * Anything not recognised is returned unchanged (objectives: `null`).
 */

type ItemName = (en: string) => string;

const JP = /[぀-ヿ一-鿿]/;
/** true when the text already contains Japanese */
export const hasJapanese = (s: string) => JP.test(s);

// ---------------------------------------------------------------- objectives

const MAP_NAMES = [
  "Streets of Tarkov", "Streets or Tarkov", "Ground Zero", "The Lab", "The Labyrinth", "Customs", "Factory", "Interchange",
  "Lighthouse", "Reserve", "Shoreline", "Woods", "Terminal", "Icebreaker",
];
const MAP_RE = MAP_NAMES.map((m) => m.replace(/ /g, "\\s+")).join("|");
/** " on Customs, Woods, or Reserve" / " in The Lab" at the end of a sentence */
const TRAILING_MAPS = new RegExp(`\\s+(?:on|in)\\s+((?:(?:${MAP_RE})(?:,\\s*|,?\\s+or\\s+))*(?:${MAP_RE}))$`, "i");

function mapName(m: string): string {
  const n = m.trim().replace(/\s+/g, " ");
  if (/^streets (of|or) tarkov$/i.test(n)) return "Streets of Tarkov";
  return MAP_NAMES.find((x) => x.toLowerCase() === n.toLowerCase()) ?? n;
}
/** "A, B, or C" -> "A、B、または C" (the official translations' style) */
function joinOr(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? "";
  if (parts.length === 2) return `${parts[0]} または ${parts[1]}`;
  return `${parts.slice(0, -1).join("、")}、または ${parts[parts.length - 1]}`;
}
const splitOr = (s: string) => s.split(/,\s*or\s+|,\s*|\s+or\s+/).map((x) => x.trim()).filter(Boolean);

/** peel " on <maps>" off the end; returns the rest and the Japanese map list ("" when none) */
function takeMaps(s: string): [string, string] {
  const m = s.match(TRAILING_MAPS);
  if (!m) return [s, ""];
  return [s.slice(0, m.index).trim(), joinOr(splitOr(m[1]).map(mapName))];
}
/** peel "(In one raid)" off the end */
function takeOneRaid(s: string): [string, string] {
  const m = s.match(/\s*\(in one raid\)\s*$/i);
  if (m) return [s.slice(0, m.index).trim(), "(1レイド中に)"];
  // story chapters write it inline: "Eliminate any 15 targets in one raid on Interchange"
  const inline = s.match(/^(.+?) in one raid\b(.*)$/i);
  return inline ? [`${inline[1]}${inline[2]}`.trim(), "(1レイド中に)"] : [s, ""];
}

/** drop a leading article */
const bare = (s: string) => s.trim().replace(/^(?:a|an|the)\s+/i, "");

const TARGETS: Record<string, string> = {
  "any target": "任意の敵",
  "any targets": "任意の敵",
  scavs: "Scav",
  scav: "Scav",
  "sniper scavs": "スナイパー Scav",
  "pmc operatives": "PMC",
  pmcs: "PMC",
  "bear pmc operatives": "BEAR の PMC",
  "usec pmc operatives": "USEC の PMC",
  rogues: "Rogue",
  raiders: "Raider",
  "black division operatives": "Black Division の隊員",
  "the goons": "The Goons",
  "any boss": "いずれかのボス",
  "their guards": "その護衛",
  "his guards": "その護衛",
  "the hooded men": "フードの男たち",
};
/** "Raiders or Black Division operatives" -> "Raider または Black Division の隊員" */
function target(s: string): string {
  const one = (x: string) => {
    const k = x.trim().replace(/^\d+\s+/, "");
    const hit = TARGETS[k.toLowerCase()];
    if (hit) return hit;
    const pos = k.match(/^(.+?)'s\s+(guards|squad)$/i);
    if (pos) return `${pos[1]} の${pos[2].toLowerCase() === "guards" ? "護衛" : "部隊"}`;
    return bare(k);
  };
  return joinOr(splitOr(s).map(one));
}

const NOUNS: Record<string, string> = { cash: "現金", "the cash": "現金", items: "アイテム", "the found items": "見つけたアイテム" };

/** an item / thing in a sentence: Japanese item name when known */
function thing(s: string, item: ItemName): string {
  const noun = NOUNS[s.trim().toLowerCase()];
  if (noun) return noun;
  let t = bare(s);
  let any = "";
  if (/^any\s+/i.test(t)) {
    t = t.replace(/^any\s+/i, "");
    any = "任意の ";
  }
  // "A, B, or C" (not inside parentheses: "Dogtag BEAR (Prestige 1 or higher)")
  const parts = t.includes("(") || !/\sor\s/.test(t) ? [t] : splitOr(t);
  if (parts.length > 1) return any + joinOr(parts.map((p) => item(bare(p))));
  return any + item(t);
}

const CATEGORIES: Record<string, string> = {
  "injury treatment": "負傷治療",
  medkits: "医療キット",
  tools: "工具",
  food: "食料",
  "flammable materials": "可燃物",
  "household goods": "生活用品",
  "electronic components": "電子部品",
  "building materials": "建築資材",
  valuables: "貴重品",
  "medical supplies": "医療物資",
};
const category = (c: string) => CATEGORIES[c.trim().toLowerCase()] ?? c.trim();

const BODY: Record<string, string> = { head: "頭", legs: "脚", thorax: "胸部", stomach: "腹部", arms: "腕" };

/**
 * Conditions of a kill objective ("with an SVDS", "from over 40 meters away", "at the train depot"...),
 * in their English order, as Japanese phrases. Returns null when a part is not understood.
 */
function killConditions(rest: string, item: ItemName): { phrases: string[]; place: string } | null {
  const KEYS = [
    "with headshots using", "with Thorax or Stomach shots using", "from over", "from less than", "while wearing",
    "while using", "without dying", "with", "using", "at", "around", "inside", "in", "along", "during",
  ];
  const re = new RegExp(`\\s+(${KEYS.map((k) => k.replace(/ /g, "\\s+")).join("|")})(?=\\s|$)`, "gi");
  const marks = [...rest.matchAll(re)];
  if (rest.trim() && (marks.length === 0 || marks[0].index !== 0)) return null;
  const phrases: string[] = [];
  let place = "";
  marks.forEach((m, i) => {
    const key = m[1].toLowerCase().replace(/\s+/g, " ");
    const end = i + 1 < marks.length ? marks[i + 1].index : rest.length;
    const arg = rest.slice(m.index! + m[0].length, end).trim();
    const meters = arg.match(/^(\d+)\s+meters?\s+away$/i);
    switch (key) {
      case "with headshots using":
        phrases.push(`${thing(arg, item)} でヘッドショットして`);
        break;
      case "with thorax or stomach shots using":
        phrases.push(`${thing(arg, item)} で胸部か腹部を撃って`);
        break;
      case "from over":
        phrases.push(meters ? `${meters[1]}m 以上離れた位置から` : `${arg} 以上離れて`);
        break;
      case "from less than":
        phrases.push(meters ? `${meters[1]}m 未満の距離で` : `${arg} 未満の距離で`);
        break;
      case "while wearing":
        phrases.push(`${thing(arg, item)} を着用して`);
        break;
      case "while using":
      case "using":
      case "with":
        phrases.push(`${thing(arg, item)} を使って`);
        break;
      case "without dying":
        phrases.push("死亡せずに");
        break;
      case "during":
        phrases.push(`${arg} の間に`);
        break;
      default:
        place = bare(arg); // at / around / inside / in / along
    }
  });
  return { phrases, place };
}

/** "<maps> の <place> で" / "<maps> で" / "<place> で" */
function where(maps: string, place: string): string {
  if (maps && place) return `${maps} の ${place} で `;
  if (maps) return `${maps} で `;
  if (place) return `${place} で `;
  return "";
}

/** a trader or person at the end of a sentence ("… to Prapor", "… with Mr. Kerman") */
const PERSON = "([A-Z][\\w.'-]*(?: [A-Z][\\w.'-]*)?)";

const CURRENCY_JA: Record<string, string> = { RUB: "ルーブル", USD: "ドル", EUR: "ユーロ" };

/** Phrases of the story chapters (wiki text, no official translation). */
function storyJa(s: string, item: ItemName): string | null {
  let m: RegExpMatchArray | null;
  const who = (x: string) => (/^the traders$/i.test(x) ? "トレーダー" : bare(x));
  if ((m = s.match(/^Survive and extract from (.+?) or visit (.+?) (\d+) times$/i)))
    return `${mapName(m[1])} から生還する、または ${mapName(m[2])} に ${m[3]} 回行く`;
  if ((m = s.match(/^Find any (\d+) items in raid from the (.+?) category$/i))) return `${category(m[2])} カテゴリのアイテムをレイド中に ${m[1]} 個見つける`;
  if ((m = s.match(/^Find (?:any )?(\d+) (.+?) in raid$/i))) return `${thing(m[2], item)} をレイド中に ${m[1]} 個見つける`;
  if ((m = s.match(/^Reach the (.+?) skill level (\d+)$/i))) return `スキル ${m[1]} をレベル ${m[2]} にする`;
  if ((m = s.match(/^Find (?:more )?information about (.+)$/i))) return `${bare(m[1])} についての情報を集める`;
  if ((m = s.match(/^Find any (?:additional )?clues(?: about (.+))?$/i))) return m[1] ? `${bare(m[1])} の手がかりを探す` : "手がかりを探す";
  if ((m = s.match(/^Visit (.+)$/i))) return `${who(m[1])} を訪ねる`;
  if ((m = s.match(/^Unlock (.+)$/i))) return `${thing(m[1], item)} を開ける`;
  if ((m = s.match(/^Inspect (.+)$/i))) return `${bare(m[1])} を調べる`;
  if ((m = s.match(/^Interrogate (.+)$/i))) return `${who(m[1])} を問い詰める`;
  if ((m = s.match(/^Listen to (.+)$/i))) return `${thing(m[1], item)} を聞く`;
  if ((m = s.match(/^Talk to (.+)$/i))) return `${who(m[1])} と話す`;
  if ((m = s.match(/^(?:Report|Report back) to (.+)$/i))) return `${who(m[1])} に報告する`;
  if ((m = s.match(/^Contact (.+)$/i))) return `${who(m[1])} に連絡する`;
  if ((m = s.match(new RegExp(`^Ask (the traders|${PERSON}) for help$`, "i")))) return `${who(m[1])} に助けを求める`;
  if ((m = s.match(new RegExp(`^Ask (the traders|${PERSON}) about (.+)$`, "i")))) return `${who(m[1])} に ${bare(m[3])} について聞く`;
  if ((m = s.match(/^Wait for (?:a response|information|news) from (.+)$/i))) return `${who(m[1])} からの連絡を待つ`;
  if ((m = s.match(/^Reach Loyalty Level (\d+) with (.+)$/i))) return `${who(m[2])} の信頼度をレベル ${m[1]} にする`;
  if ((m = s.match(/^Reach ([\d.]+) (?:reputation|standing) with (.+)$/i))) return `${who(m[2])} の評価を ${m[1]} にする`;
  if ((m = s.match(/^Stay on good terms with (.+)$/i))) return `${who(m[1])} との良好な関係を保つ`;
  if ((m = s.match(/^Gain access to (.+)$/i))) return `${bare(m[1])} を利用できるようにする`;
  if ((m = s.match(/^Ensure access to (.+)$/i))) return `${mapName(bare(m[1]))} へ行けるようにする`;
  if ((m = s.match(/^Escape (?:from )?(.+)$/i)) && !/ /.test(m[1].replace(/^(Ground Zero|Streets of Tarkov|The Lab)$/i, "x"))) return `${mapName(bare(m[1]))} から脱出する`;
  if ((m = s.match(/^Obtain (.+?) level (\d+)$/i))) return `隠れ家の ${bare(m[1])} をレベル ${m[2]} にする`;
  if ((m = s.match(new RegExp(`^(?:Hand over|Bring|Deliver) (.+?) to ${PERSON}$`)))) return `${who(m[2])} に ${thing(m[1], item)} を渡す`;
  if ((m = s.match(/^Learn more about (.+)$/i))) return `${bare(m[1])} について調べる`;
  if ((m = s.match(/^Read (.+)$/i))) return `${thing(m[1], item)} を読む`;
  if ((m = s.match(/^Retrieve (.+?) from (.+)$/i))) return `${bare(m[2])} から ${thing(m[1], item)} を回収する`;
  if ((m = s.match(/^Retrieve (.+)$/i))) return `${thing(m[1], item)} を回収する`;
  if ((m = s.match(/^Collect the required amount in (RUB|USD|EUR): ([\d,]+)$/i))) return `必要な額(${m[2]} ${CURRENCY_JA[m[1].toUpperCase()]})を集める`;
  if ((m = s.match(/^Collect the required ([\d,]+) (Roubles|USD|Dollars|Euros|EUR)$/i))) return `必要な額(${m[1]} ${CURRENCY_JA[m[2].toUpperCase().replace("ROUBLES", "RUB").replace("DOLLARS", "USD").replace("EUROS", "EUR")]})を集める`;
  return null;
}

/**
 * Japanese for a story chapter objective, or null to keep the English line: also null when the
 * pattern matched but a long English clause would be left inside the Japanese sentence.
 */
export function storyStepJa(en: string, item: ItemName): string | null {
  const ja = objectiveJa(en, item);
  if (!ja) return null;
  const longestEnglish = Math.max(0, ...(ja.match(/[A-Za-z0-9'".,()-]+(?: [A-Za-z0-9'".,()-]+)*/g) ?? []).map((r) => r.split(" ").length));
  return longestEnglish >= 6 ? null : ja;
}

/** one-off sentences */
const FIXED: Record<string, string> = {
  "gain the fatigue status effect (by exhausting leg stamina) and maintain it for 8 minutes": "疲労状態(脚のスタミナを使い切る)になり、8分間維持する",
  "search glukhar's guards and collect their helmets of class 4 or higher": "Glukhar の護衛を調べ、クラス4以上のヘルメットを回収する",
  "win a match claiming at least 2nd place in the team in teamfight, blastgang, or checkpoint mode": "TeamFight、BlastGang、または CheckPoint モードで、チーム内2位以上で試合に勝つ",
};

/**
 * Japanese for an objective sentence that tarkov.dev has not translated, or null when the
 * sentence does not follow a known pattern.
 */
export function objectiveJa(en: string, item: ItemName): string | null {
  let s = en.trim().replace(/\s+/g, " ").replace(/Streets or Tarkov/gi, "Streets of Tarkov");
  const fixed = FIXED[s.toLowerCase()];
  if (fixed) return fixed;
  let raid: string;
  [s, raid] = takeOneRaid(s);
  let m: RegExpMatchArray | null;

  // --- story chapters: traders, access, reputation, hideout ---
  const story = storyJa(s, item);
  if (story) return `${story}${raid}`;

  // --- kills ---
  if ((m = s.replace(/^Eliminate any (\d+) targets?\b/i, "Eliminate $1 any targets").match(/^Eliminate (?:(\d+) )?(.+)$/i))) {
    const n = m[1] ? ` ${m[1]} 体` : " ";
    let maps: string;
    [s, maps] = takeMaps(m[2]);
    const t = s.match(/^(.+?)((?:\s+(?:with|while|from|without|using|at|around|inside|in|along|during)\b.*)?)$/i);
    if (!t) return null;
    const c = killConditions(t[2], item);
    if (!c) return null;
    return `${where(maps, c.place)}${c.phrases.join(" ")}${c.phrases.length ? " " : ""}${target(t[1])} を${n}キルする${raid}`.replace(/\s+/g, " ").replace(/ を キル/, " をキル").trim();
  }
  if ((m = s.match(/^Locate and neutralize (.+)$/i))) {
    let maps: string;
    [s, maps] = takeMaps(m[1]);
    const t = s.match(/^(.+?)((?:\s+(?:with|while|from|without|using)\b.*)?)$/i);
    if (!t) return null;
    const c = killConditions(t[2], item);
    if (!c) return null;
    return `${where(maps, c.place)}${c.phrases.join(" ")}${c.phrases.length ? " " : ""}${target(t[1])} を見つけて倒す${raid}`.replace(/\s+/g, " ").trim();
  }
  if ((m = s.match(/^Shoot (any target|.+?) in the (head|legs|thorax|stomach|arms)(.*)$/i))) {
    let rest: string, maps: string;
    [rest, maps] = takeMaps(m[3]);
    const c = killConditions(rest, item);
    if (!c) return null;
    return `${where(maps, c.place)}${c.phrases.join(" ")}${c.phrases.length ? " " : ""}${target(m[1])}の${BODY[m[2].toLowerCase()]}を撃つ${raid}`.replace(/\s+/g, " ").trim();
  }

  // --- find / obtain ---
  if ((m = s.match(/^Find the items from the (.+?) category in raid$/i))) return `${category(m[1])} カテゴリのアイテムをレイド中に見つける${raid}`;
  if ((m = s.match(/^Find the item in raid:? (.+)$/i))) return `${thing(m[1], item)} をレイド中に見つける${raid}`;
  if ((m = s.match(/^Find the item: (.+)$/i))) return `${thing(m[1], item)} を見つける${raid}`;
  if ((m = s.match(/^Obtain the item: (.+)$/i))) return `${thing(m[1], item)} を入手する${raid}`;
  if ((m = s.match(/^Locate and obtain (.+)$/i))) {
    const [what, maps] = takeMaps(m[1]);
    const at = what.match(/^(.+?) (?:at|in|from|behind|on) (.+)$/i);
    if (at) return `${where(maps, bare(at[2]))}${thing(at[1], item)} を見つけて入手する${raid}`;
    return `${where(maps, "")}${thing(what, item)} を見つけて入手する${raid}`;
  }
  if ((m = s.match(/^Obtain (.+)$/i))) return `${thing(m[1], item)} を入手する${raid}`;

  // --- hand over ---
  if ((m = s.match(/^Hand over (?:any|the) found in raid items from the (.+?) category$/i))) return `レイド中に見つけた ${category(m[1])} カテゴリのアイテムを渡す`;
  if ((m = s.match(/^Hand over any items from the (.+?) category$/i))) return `${category(m[1])} カテゴリのアイテムを渡す`;
  if ((m = s.match(/^Hand over the found in raid items?:? (.+)$/i))) return `レイド中に見つけた ${thing(m[1], item)} を渡す`;
  if ((m = s.match(/^Hand over (?:any|the) found in raid (.+)$/i))) return `レイド中に見つけた ${thing(m[1], item)} を渡す`;
  if ((m = s.match(/^Hand over the items?: (.+)$/i))) return `${thing(m[1], item)} を渡す`;
  if (/^Hand over the items?$/i.test(s)) return "アイテムを渡す";
  if (/^Hand over the found item$/i.test(s)) return "見つけたアイテムを渡す";
  if (/^Hand over the found info$/i.test(s)) return "見つけた情報を渡す";
  if (/^Hand over RUB$/i.test(s)) return "ルーブルを渡す";
  if ((m = s.match(/^Hand over (.+)$/i))) return `${thing(m[1], item)} を渡す`;

  // --- extract ---
  if ((m = s.match(/^Survive and extract from the location$/i))) return `このロケーションから生還する${raid}`;
  if ((m = s.match(/^Survive and extract from (.+?)(?: with the "Survived" exit status)?$/i))) {
    const exit = /"Survived" exit status/i.test(s);
    const through = m[1].match(/^(.+?) through (.+)$/i);
    if (through) return `${joinOr(splitOr(through[1]).map(mapName))} から ${through[2]} を通って生還する${raid}`;
    return `${joinOr(splitOr(m[1]).map(mapName))} から${exit ? "「Survived」ステータスで" : ""}生還する${raid}`;
  }
  if ((m = s.match(/^Extract from (.+?) through (.+?)(?: while wearing (.+))?$/i))) {
    const wear = m[3] ? `${thing(m[3], item)} を着用して ` : "";
    return `${wear}${joinOr(splitOr(m[1]).map(mapName))} から ${m[2]} を通って脱出する${raid}`;
  }

  // --- mark / plant ---
  {
    const [body, maps] = takeMaps(s);
    let mk: RegExpMatchArray | null;
    if ((mk = body.match(/^(Locate and )?mark (.+?) with an MS2000 Marker$/i))) {
      return `${where(maps, "")}${bare(mk[2])} を${mk[1] ? "見つけて " : " "}MS2000 マーカーでマークする${raid}`;
    }
    if ((mk = body.match(/^(?:Install|Plant) (?:the |a |an )?(first |second |third )?(WI-FI Camera|Wi-Fi Camera|hacking device) (at|in|by|near) (.+)$/i))) {
      const ord = mk[1] ? { "first ": "1台目の", "second ": "2台目の", "third ": "3台目の" }[mk[1].toLowerCase()] : "";
      const what = /hacking/i.test(mk[2]) ? "ハッキングデバイス" : "WI-FI カメラ";
      return `${where(maps, bare(mk[4]))}${ord}${what}を設置する${raid}`;
    }
    if ((mk = body.match(/^Stash (.+?) (in|at|by|inside) (.+)$/i))) {
      return `${where(maps, bare(mk[3]))}${thing(mk[1], item)} を隠す${raid}`;
    }
    if ((mk = body.match(/^Locate (.+)$/i))) {
      const at = mk[1].match(/^(.+?) (inside|on|in|at|near) (.+)$/i);
      if (at) return `${where(maps, bare(at[3]))}${bare(at[1])} を見つける${raid}`;
      return `${where(maps, "")}${bare(mk[1])} を見つける${raid}`;
    }
    if ((mk = body.match(/^Check (.+)$/i))) return `${where(maps, "")}${bare(mk[1])} を調べる${raid}`;
    if ((mk = body.match(/^Investigate (.+)$/i))) return `${where(maps, "")}${bare(mk[1])} を調査する${raid}`;
    if ((mk = body.match(/^Return to (.+)$/i))) return `${where(maps, "")}${bare(mk[1])} に戻る${raid}`;
    if ((mk = body.match(/^Repair the equipment in (.+)$/i))) return `${where(maps, bare(mk[1]))}機器を修理する${raid}`;
    if ((mk = body.match(/^Repair (.+)$/i))) return `${where(maps, "")}${bare(mk[1])} を修理する${raid}`;
    if ((mk = body.match(/^Search (.+)$/i))) return `${where(maps, "")}${bare(mk[1])} を調べる${raid}`;
    if ((mk = body.match(/^Arrive at (.+)$/i))) return `${where(maps, "")}${bare(mk[1])} に到着する${raid}`;
    if ((mk = body.match(/^Access (.+)$/i))) return `${where(maps, "")}${bare(mk[1])} に入る${raid}`;
    if ((mk = body.match(/^(?:Launch|Shoot) a yellow signal flare at (.+)$/i))) return `${where(maps, bare(mk[1]))}黄色の信号弾を打ち上げる${raid}`;
    if ((mk = body.match(/^You must not kill (.+?)(?: on (.+?))? while the task is active$/i))) {
      return `タスク中は ${mk[2] ? `${mapName(mk[2])} で ` : ""}${target(mk[1])} をキルしてはならない`;
    }
  }
  if ((m = s.match(/^You must not kill (.+?) on (.+?) while the task is active$/i))) {
    return `タスク中は ${joinOr(splitOr(m[2]).map(mapName))} で ${target(m[1])} をキルしてはならない`;
  }
  if ((m = s.match(/^Bring (.+?) into raid$/i))) return `${thing(m[1], item)} をレイドに持ち込む`;
  if ((m = s.match(/^Use the transit from (.+?) to (.+)$/i))) return `${mapName(m[1])} から ${mapName(m[2])} へのトランジットを使う${raid}`;
  if ((m = s.match(/^Claim a trophy from (.+)$/i))) return `${m[1]} から戦利品を手に入れる${raid}`;
  return null;
}

// ---------------------------------------------------------------- items tab

const STATUS: [RegExp, string][] = [
  [/\[On Painkillers\]/g, "[鎮痛剤効果]"],
  [/\[Pain\]/g, "[痛み]"],
  [/\[Concussion\]/g, "[脳震盪]"],
  [/\[Fracture\]/g, "[骨折]"],
  [/\[Light bleeding\]/g, "[軽出血]"],
  [/\[Heavy bleeding\]/g, "[重出血]"],
  [/\[Hands tremor\]/g, "[手の震え]"],
  [/\[Tunnel vision\]/g, "[視野狭窄]"],
  [/\[Fresh Wound\]/g, "[新しい傷]"],
  [/\[Restores HP\]/g, "[HP回復]"],
  [/\[Poisoning\]/g, "[中毒]"],
];
const ATTR: Record<string, string> = {
  "stress resistance": "ストレス耐性",
  strength: "筋力",
  endurance: "持久力",
  attention: "注意力",
  perception: "知覚",
  intellect: "知性",
  immunity: "免疫",
  metabolism: "代謝",
  health: "健康",
  vitality: "生命力",
  charisma: "カリスマ",
  "mag drills": "マガジン操作",
  "energy recovery": "エネルギー回復",
  "hydration recovery": "水分回復",
  "health regeneration": "体力回復",
  "stamina recovery rate": "スタミナ回復速度",
  "maximum stamina": "最大スタミナ",
  "weight limit": "重量制限",
  "damage taken": "被ダメージ",
};
const attr = (a: string) => ATTR[a.trim().toLowerCase()] ?? a.trim();

/** item effect text from the wiki (buffs / debuffs) in Japanese; unknown parts stay English */
export function effectJa(text: string): string {
  let s = text;
  s = s.replace(/(\d+)s Delay; (\d+)s Duration:/g, "$1秒後から$2秒間:");
  s = s.replace(/(\d+)% Chance:/g, "$1%の確率で:");
  s = s.replace(/\b(Increases|Decreases) ([A-Za-z ]+?) \(([^)]*)\)/g, (_, dir, a, v) => `${attr(a)} ${dir === "Increases" ? "上昇" : "低下"} (${v})`);
  s = s.replace(/\b(Increases|Decreases) damage taken\b/g, (_, dir) => `被ダメージ${dir === "Increases" ? "上昇" : "低下"}`);
  s = s.replace(/\bLowers body temperature\b/g, "体温低下");
  s = s.replace(/\bRaises body temperature\b/g, "体温上昇");
  s = s.replace(/Antidote \(removes and prevents \[Poisoning\]\)/g, "解毒([中毒]を解除・予防)");
  s = s.replace(/Stops and prevents/g, "止血・予防:");
  s = s.replace(/Destroyed body part \(except head and thorax\)/g, "部位の破壊(頭部・胸部を除く)");
  s = s.replace(/\(except the head\)/g, "(頭部を除く)");
  s = s.replace(/of maximum part HP/g, "(部位の最大HPに対して)");
  s = s.replace(/only when treating heavy bleeding/g, "(重出血の治療時のみ)");
  s = s.replace(/Radiation [Ee]xposure/g, "被曝");
  s = s.replace(/\bEnergy \(/g, "エネルギー (");
  s = s.replace(/\bHydration \(/g, "水分 (");
  s = s.replace(/\bfor (\d+) seconds\b/g, "($1秒)");
  s = s.replace(/\bRemoves:/g, "解除:");
  s = s.replace(/\bAdds:/g, "付与:");
  s = s.replace(/\bCauses:?/g, "発生:");
  for (const [re, ja] of STATUS) s = s.replace(re, ja);
  return s;
}

/** "1 needs to be found in raid for the quest Collector" -> Japanese */
export function noteJa(note: string): string {
  let m: RegExpMatchArray | null;
  if ((m = note.match(/^(\d+) needs? to be found in raid for the quest (.+)$/))) return `タスク「${m[2]}」でレイド中に見つけたものが ${m[1]} 個必要`;
  if ((m = note.match(/^(\d+) needs? to be obtained for the quest (.+)$/))) return `タスク「${m[2]}」で ${m[1]} 個必要`;
  if ((m = note.match(/^(\d+) (?:is|are) used in the quest (.+)$/))) return `タスク「${m[2]}」で ${m[1]} 個使用`;
  if ((m = note.match(/^(\d+) needs? to be found in raid for the Scav Case$/))) return `Scav Case でレイド中に見つけたものが ${m[1]} 個必要`;
  return note;
}

/** ammo source: "Prapor LL3 after Oil Run / Workbench LV1", "Loot only" */
export function sourceJa(src: string): string {
  return src
    .replace(/Loot only/g, "ルートのみ")
    .replace(/Workbench LV(\d+)/g, "作業台 Lv$1")
    .replace(/\b(LL\d+) after ([^/]+?)(?=\s*\/|$)/g, "$1($2 完了後)");
}

const MED: Record<string, string> = {
  "medical items": "医療品",
  "injectors and stimulants": "注射器・刺激剤",
  pills: "錠剤",
  "injury treatment": "負傷治療",
  medkit: "医療キット",
  painkiller: "鎮痛剤",
  stimulant: "刺激剤",
};
/** medical group / kind names */
export const medJa = (s: string) => MED[s.trim().toLowerCase()] ?? s;
