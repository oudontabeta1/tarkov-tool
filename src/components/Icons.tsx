import { useContext, useState, type ReactNode } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { DataContext } from "../context";

/**
 * Wiki icon. Served from the local cache (icon:// protocol, works offline);
 * falls back to the wiki's own URL, then to nothing.
 */
function WikiImage({
  file, size, className, alt = "", title, onLoaded,
}: {
  file: string;
  size: number;
  className: string;
  alt?: string;
  title?: string;
  onLoaded: () => void;
}) {
  const { files } = useContext(DataContext);
  const [stage, setStage] = useState(0); // 0 = local cache, 1 = remote URL, 2 = give up
  const remote = files[file];
  if (stage >= 2) return null;
  const src = stage === 0 ? convertFileSrc(file, "icon") : remote;
  if (!src) return null;
  return (
    <img
      key={`${file}:${stage}`}
      className={className}
      src={src}
      width={size}
      height={size}
      alt={alt}
      title={title}
      loading="lazy"
      referrerPolicy="no-referrer"
      ref={(el) => {
        // an image that finished loading before React attached `onLoad` would never report it
        if (el && el.complete && el.naturalWidth > 0) onLoaded();
      }}
      onLoad={onLoaded}
      onError={() => setStage((s) => (s === 0 && remote ? 1 : 2))}
    />
  );
}

/** Item icon; an empty box until (or unless) the image loads. */
export function ItemIcon({ file, name, size = 28 }: { file?: string | null; name?: string; size?: number }) {
  const { files, nameIcon } = useContext(DataContext);
  const [loaded, setLoaded] = useState(false);
  const f = file ?? (name ? nameIcon[name] : undefined);
  const known = !!f && !!files[f];
  return (
    <span className="icon-wrap" style={{ width: size, height: size }}>
      {!loaded && <span className="icon ph" />}
      {known && <WikiImage key={f} file={f!} size={size} className="icon" onLoaded={() => setLoaded(true)} />}
    </span>
  );
}

/**
 * Icon from a full URL (tarkov.dev item images); an empty box until (or unless) it loads.
 * The image sits on top of the placeholder instead of being hidden: a `loading="lazy"` image
 * with `display: none` is never fetched.
 */
export function UrlIcon({ src, size = 28, alt = "" }: { src?: string | null; size?: number; alt?: string }) {
  // remember which URL loaded / failed, so a new `src` starts over
  const [loaded, setLoaded] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const ok = !!src && loaded === src;
  return (
    <span className="icon-wrap" style={{ width: size, height: size }}>
      {!ok && <span className="icon ph" />}
      {src && failed !== src && (
        <img
          key={src}
          src={src}
          alt={alt}
          width={size}
          height={size}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="icon"
          ref={(el) => {
            // an image that finished loading before React attached `onLoad` would never report it
            if (el && el.complete && el.naturalWidth > 0) setLoaded(src);
          }}
          onLoad={() => setLoaded(src)}
          onError={() => setFailed(src)}
        />
      )}
    </span>
  );
}

const hue = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);

/** Trader portrait; initials on a coloured disc until (or unless) the wiki icon loads. */
export function TraderAvatar({ name, size = 26 }: { name: string; size?: number }) {
  const { files, traders } = useContext(DataContext);
  const [loaded, setLoaded] = useState(false);
  const icon = traders.find((t) => t.name === name)?.icon;
  const known = !!icon && !!files[icon];
  return (
    <span className="icon-wrap" style={{ width: size, height: size }}>
      {!loaded && (
        <span className="avatar" title={name} style={{ width: size, height: size, background: `hsl(${hue(name)} 40% 32%)`, fontSize: size * 0.42 }}>
          {name.slice(0, 2)}
        </span>
      )}
      {known && <WikiImage key={icon} file={icon!} size={size} className="avatar" alt={name} title={name} onLoaded={() => setLoaded(true)} />}
    </span>
  );
}

/** line icons (stroke = currentColor), used instead of emoji */
const PATHS: Record<string, ReactNode> = {
  search: (<><circle cx="11" cy="11" r="7" /><path d="M16.5 16.5 21 21" /></>),
  pin: (<><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></>),
  map: (<><path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z" /><path d="M9 3v15M15 6v15" /></>),
  globe: (<><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18a14 14 0 0 1 0-18z" /></>),
  lock: (<><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>),
  sync: (<><path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4" /><path d="M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4" /></>),
};
export type IconName = "search" | "pin" | "map" | "globe" | "lock" | "sync";

export function Icon({ name, size = 14, label }: { name: IconName; size?: number; label?: string }) {
  return (
    <svg
      className="ui-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {PATHS[name]}
    </svg>
  );
}
