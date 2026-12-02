import { useContext, useEffect, useImperativeHandle, useRef, type Ref } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { DataContext } from "../context";
import { pointKindLabel, useI18n, type I18n } from "../i18n";
import { makeCrs, toLatLng, toLatLngBounds } from "../mapcrs";
import type { MapInfo, Quest, TaskPoint } from "../types";

const GLYPH: Record<string, string> = {
  visit: "◎", mark: "✚", plantItem: "▼", plantQuestItem: "▼", findItem: "◆", findQuestItem: "?", shoot: "⌖", buildWeapon: "⚙",
};

const hueOf = (id: string) => [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 11);
/** Stable per-task colour, shared by the markers and the task lists next to the map. */
export const colorOf = (id: string) => `hsl(${hueOf(id)} 70% 55%)`;

function pointIcon(kind: string, color: string, focused: boolean) {
  return L.divIcon({
    className: `pt-icon${focused ? " focus" : ""}`,
    html: `<span style="background:${color}">${GLYPH[kind] ?? "●"}</span>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

function popupFor(task: Quest, p: TaskPoint, label: string, i18n: I18n, open: (id: string) => void) {
  const box = document.createElement("div");
  box.className = "pt-popup";
  const title = document.createElement("b");
  title.textContent = task.title;
  const what = document.createElement("div");
  what.textContent = `${pointKindLabel(p.kind, i18n.lang)}${label ? ` — ${label}` : ""}`;
  const btn = document.createElement("button");
  btn.textContent = i18n.tr("タスクの詳細 ▶", "Task details ▶");
  btn.onclick = () => open(task.id);
  box.append(title, what, btn);
  return box;
}

export interface MapCanvasHandle {
  /** zoom to the points of one task */
  fitTask: (id: string) => void;
}

interface Props {
  info: MapInfo | undefined;
  /** points of this map */
  points: TaskPoint[];
  /** task ids whose points are drawn */
  visible: Set<string>;
  byId: Map<string, Quest>;
  /** highlighted task (bigger markers) */
  focus?: string | null;
  /** when this string changes, the view is fitted to the visible points again */
  fitKey: string;
  onOpenTask: (id: string) => void;
  ref?: Ref<MapCanvasHandle>;
}

/** Leaflet map of one Tarkov map with task objective points (shared by the Raid and Map tabs). */
export default function MapCanvas({ info, points, visible, byId, focus = null, fitKey, onOpenTask, ref }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const lastFit = useRef("");
  const openRef = useRef(onOpenTask);
  openRef.current = onOpenTask;
  const visibleKey = [...visible].join(",");
  const i18n = useI18n();
  const { game } = useContext(DataContext);
  /** the objective's text in the current language (the point's own label is English) */
  const labelOf = (p: TaskPoint) => {
    const o = game[p.task_id]?.find((g) => g.id === p.objective_id);
    if (!o) return p.label;
    return (i18n.lang === "ja" ? o.text_ja || o.text_en : o.text_en || o.text_ja) || p.label;
  };

  useEffect(() => {
    const base = info?.svg_bounds ?? info?.bounds;
    if (!el.current || !info || !base) return;
    const m = L.map(el.current, { crs: makeCrs(info), minZoom: info.min_zoom, maxZoom: info.max_zoom + 1, zoomSnap: 0.25, zoomDelta: 0.5 });
    const bounds = toLatLngBounds(base);
    if (info.svg) L.imageOverlay(info.svg, bounds).addTo(m);
    else if (info.tiles && info.bounds) {
      L.tileLayer(info.tiles, { minZoom: info.min_zoom, maxZoom: info.max_zoom + 1, maxNativeZoom: info.max_zoom, bounds: toLatLngBounds(info.bounds) }).addTo(m);
    }
    m.attributionControl.addAttribution(i18n.tr("地図: tarkov.dev", "Map: tarkov.dev"));
    m.fitBounds(bounds);
    layerRef.current = L.layerGroup().addTo(m);
    mapRef.current = m;
    lastFit.current = "";
    // the panel can change size without a window resize (layout changes)
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      m.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, [info]);

  useEffect(() => {
    const m = mapRef.current;
    const g = layerRef.current;
    if (!m || !g || !info) return;
    g.clearLayers();
    const all: L.LatLng[] = [];
    for (const p of points) {
      const task = byId.get(p.task_id);
      if (!task || !visible.has(p.task_id)) continue;
      const color = colorOf(task.id);
      const ll = toLatLng(p.x, p.z);
      all.push(ll);
      if (p.outline.length >= 3) {
        L.polygon(p.outline.map(([x, z]) => toLatLng(x, z)), { color, weight: 2, fillColor: color, fillOpacity: 0.18 }).addTo(g);
      }
      L.marker(ll, { icon: pointIcon(p.kind, color, focus === task.id), keyboard: false, zIndexOffset: focus === task.id ? 1000 : 0 })
        .bindTooltip(task.title, { direction: "top", offset: [0, -10] })
        .bindPopup(popupFor(task, p, labelOf(p), i18n, (id) => openRef.current(id)))
        .addTo(g);
    }
    const token = `${info.name}|${fitKey}`;
    if (all.length > 0 && lastFit.current !== token) {
      lastFit.current = token;
      m.fitBounds(L.latLngBounds(all).pad(0.3), { maxZoom: info.max_zoom - 1 });
    }
    // eslint-disable-next-line
  }, [info, points, visibleKey, fitKey, focus, i18n, game]);

  useImperativeHandle(
    ref,
    () => ({
      fitTask: (id: string) => {
        const m = mapRef.current;
        if (!m || !info) return;
        const ll = points.filter((p) => p.task_id === id).map((p) => toLatLng(p.x, p.z));
        if (ll.length) m.fitBounds(L.latLngBounds(ll).pad(0.4), { maxZoom: info.max_zoom - 1 });
      },
    }),
    [info, points],
  );

  return <div className="map-canvas" ref={el} />;
}
