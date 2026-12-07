import type { ReactNode } from "react";
import { useI18n } from "../i18n";
import { TraderAvatar } from "./Icons";

/** round reward badge; its colour comes from the `kind` class (see styles.css, reward colours) */
const Disc = ({ size, kind, children, title }: { size: number; kind: string; children: ReactNode; title: string }) => (
  <span className={`reward-disc ${kind}`} title={title} style={{ width: size, height: size, fontSize: size * 0.4 }}>
    {children}
  </span>
);

export const XpIcon = ({ size = 44 }: { size?: number }) => (
  <Disc size={size} kind="xp" title="EXP">XP</Disc>
);

const SYMBOL: Record<string, string> = { roubles: "₽", dollars: "$", euros: "€" };
export const currencyOf = (text: string) => (/dollars/i.test(text) ? "dollars" : /euros/i.test(text) ? "euros" : "roubles");

export const MoneyIcon = ({ text, size = 44 }: { text: string; size?: number }) => {
  const cur = currencyOf(text);
  return <Disc size={size} kind={cur} title={cur}>{SYMBOL[cur]}</Disc>;
};

export const SkillIcon = ({ size = 44 }: { size?: number }) => (
  <span className="reward-disc skill" title="Skill" style={{ width: size, height: size }}>
    <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 18 L10 11 L14 15 L20 6" />
      <path d="M15 6 H20 V11" />
    </svg>
  </span>
);

export const UnlockIcon = ({ size = 44 }: { size?: number }) => (
  <span className="reward-disc unlock" title="Unlock" style={{ width: size, height: size }}>
    <svg width={size * 0.55} height={size * 0.55} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11 V8 a4 4 0 0 1 7.5 -2" />
    </svg>
  </span>
);

/** "Prapor Rep +0.1" -> trader portrait + the change, green for gains and red for losses. */
export function RepLine({ text, size = 44 }: { text: string; size?: number }) {
  const m = text.match(/^(.+?)\s+Rep\b\s*(.*)$/i);
  const trader = m?.[1] ?? "";
  const delta = m?.[2] ?? text;
  const neg = /-\s*\d/.test(delta);
  const { tr } = useI18n();
  return (
    <>
      {trader ? <TraderAvatar name={trader} size={size} /> : <Disc size={size} kind="rep" title="Rep">Rep</Disc>}
      <span>
        {trader} {tr("評価", "rep")} <b className={neg ? "bad" : "good"}>{delta}</b>
      </span>
    </>
  );
}
