import React, { useEffect, useRef, useState } from "react";
import { DEFAULT_CENTER, DEFAULT_ZOOM, loadLeaflet } from "@/components/Map/CustomerMap";

// text: a short badge (e.g. initials) drawn in a circle of `color`; ring: its border colour.
// id (with text): a live marker that is kept between renders and glides to its new position (open popups stay open).
export type MapMarker = { lat: number; lng: number; color: string; label?: string; popup?: string; size?: number; text?: string; ring?: string; id?: string };
export type MapLine = { points: [number, number][]; color: string; weight?: number; dashed?: boolean };
export type MapCircle = { lat: number; lng: number; radius: number; color: string; popup?: string };

interface Props {
  markers?: MapMarker[];
  lines?: MapLine[];
  circles?: MapCircle[];
  height?: string;
  // The view re-fits only when this changes, so polling refreshes don't move the map.
  fitKey?: string;
  onClick?: (lat: number, lng: number) => void;
}

const badge = (m: MapMarker) =>
  `<div style="width:30px;height:30px;border-radius:50%;background:${m.color};border:3px solid ${m.ring || "#fff"};box-shadow:0 1px 4px rgba(0,0,0,.35);color:#fff;font:700 12px/24px system-ui,sans-serif;text-align:center">${m.text}</div>`;

// Move a marker smoothly over `ms` instead of jumping; a newer move cancels the running one.
function glide(mk: any, lat: number, lng: number, ms = 1000) {
  cancelAnimationFrame(mk._glide);
  const from = mk.getLatLng();
  if (from.lat === lat && from.lng === lng) return;
  const t0 = performance.now();
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / ms);
    mk.setLatLng([from.lat + (lat - from.lat) * k, from.lng + (lng - from.lng) * k]);
    if (k < 1) mk._glide = requestAnimationFrame(step);
  };
  mk._glide = requestAnimationFrame(step);
}

// Leaflet map for the trip pages: markers, routes and geofence circles.
// Load with next/dynamic and ssr:false (Leaflet needs the DOM).
const TrackMap = ({ markers = [], lines = [], circles = [], height = "60vh", fitKey, onClick }: Props) => {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<any>(null);
  const layer = useRef<any>(null);
  const fitted = useRef<string | undefined>(undefined);
  const kept = useRef(new Map<string, { mk: any; html: string }>());
  const clickRef = useRef(onClick);
  clickRef.current = onClick;
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    loadLeaflet().then((L) => {
      if (!alive || !el.current || map.current) return;
      map.current = L.map(el.current).setView(DEFAULT_CENTER, DEFAULT_ZOOM);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap contributors",
      }).addTo(map.current);
      layer.current = L.layerGroup().addTo(map.current);
      map.current.on("click", (e: any) => clickRef.current?.(e.latlng.lat, e.latlng.lng));
      setReady(true);
    });
    return () => {
      alive = false;
      map.current?.remove();
      kept.current.clear();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const L = (window as any).L;
    if (!ready || !L) return;
    layer.current.clearLayers();
    const bounds: [number, number][] = [];
    circles.forEach((c) => {
      const circle = L.circle([c.lat, c.lng], { radius: c.radius, color: c.color, weight: 1.5, fillOpacity: 0.08 }).addTo(layer.current);
      if (c.popup) circle.bindPopup(c.popup);
      bounds.push([c.lat, c.lng]);
    });
    lines.forEach((l) => {
      if (l.points.length < 2) return;
      L.polyline(l.points, { color: l.color, weight: l.weight || 4, opacity: 0.85, dashArray: l.dashed ? "6 6" : undefined }).addTo(layer.current);
      bounds.push(...l.points);
    });
    const seen = new Set<string>();
    markers.forEach((m) => {
      bounds.push([m.lat, m.lng]);
      if (!m.id) return;
      seen.add(m.id);
      const html = m.text ? badge(m) : "";
      let k = kept.current.get(m.id);
      if (!k) {
        k = { mk: L.marker([m.lat, m.lng], { icon: L.divIcon({ className: "", iconSize: [30, 30], iconAnchor: [15, 15], html }) }).addTo(map.current), html };
        kept.current.set(m.id, k);
      } else {
        glide(k.mk, m.lat, m.lng);
        if (k.html !== html) k.mk.setIcon(L.divIcon({ className: "", iconSize: [30, 30], iconAnchor: [15, 15], html }));
        k.html = html;
      }
      if (m.popup) k.mk.getPopup() ? k.mk.setPopupContent(m.popup) : k.mk.bindPopup(m.popup);
      if (m.label) k.mk.getTooltip() ? k.mk.setTooltipContent(m.label) : k.mk.bindTooltip(m.label);
    });
    kept.current.forEach((k, id) => {
      if (seen.has(id)) return;
      map.current.removeLayer(k.mk);
      kept.current.delete(id);
    });
    markers.forEach((m) => {
      if (m.id) return;
      const mk = m.text
        ? L.marker([m.lat, m.lng], {
            icon: L.divIcon({
              className: "",
              iconSize: [30, 30],
              iconAnchor: [15, 15],
              html: badge(m),
            }),
          }).addTo(layer.current)
        : L.circleMarker([m.lat, m.lng], { radius: m.size || 8, color: "#fff", weight: 2, fillColor: m.color, fillOpacity: 1 }).addTo(layer.current);
      if (m.popup) mk.bindPopup(m.popup);
      if (m.label) mk.bindTooltip(m.label);
    });
    if (fitted.current !== fitKey && bounds.length) {
      fitted.current = fitKey;
      map.current.fitBounds(bounds, { padding: [30, 30], maxZoom: 16 });
    }
  }, [ready, markers, lines, circles, fitKey]);

  return <div ref={el} style={{ height }} className="w-full rounded-lg border border-gray-200 z-0" />;
};

export default TrackMap;
