import { openUrl } from "@tauri-apps/plugin-opener";
import { useI18n } from "../i18n";
import { wikiUrl } from "../util";

/** Small ↗ button that opens the item's wiki page in the system browser. */
export default function WikiLink({ title }: { title: string }) {
  const { tr } = useI18n();
  return (
    <button className="wikilink" title={`${tr("Wikiで開く", "Open on the wiki")}: ${wikiUrl(title)}`} onClick={() => openUrl(wikiUrl(title)).catch(() => {})}>
      ↗
    </button>
  );
}
