"use client";

import {
  APIProvider, AdvancedMarker, ColorScheme, InfoWindow, Map as GoogleMap, Polyline, useMap,
} from "@vis.gl/react-google-maps";
import { Component, useEffect, useMemo, useState, type ReactNode } from "react";

export type LatLng = { lat: number; lng: number };

export type MapStop = LatLng & {
  key: string;
  kind: "place" | "restaurant";
  /** Visiting order within a day ("1", "2", …); null in the all-days view, which shows plain dots. */
  label: string | null;
  name: string;
  detail: string;
  rating: number | null;
  mapsUrl: string;
};

const signature = (points: LatLng[]) => points.map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join("|");

/** Re-frames the map whenever the set of stops changes (not when one is focused). */
function FitBounds({ points, fallback }: { points: LatLng[]; fallback: LatLng | null }) {
  const map = useMap();
  const sig = signature(points);
  useEffect(() => {
    if (!map) return;
    if (points.length === 0) {
      if (fallback) { map.setCenter(fallback); map.setZoom(12); }
      return;
    }
    if (points.length === 1) { map.setCenter(points[0]); map.setZoom(15); return; }
    const lats = points.map((p) => p.lat);
    const lngs = points.map((p) => p.lng);
    map.fitBounds(
      { north: Math.max(...lats), south: Math.min(...lats), east: Math.max(...lngs), west: Math.min(...lngs) },
      56,
    );
    // Only the stops' positions matter; `points` is a new array on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, sig, fallback?.lat, fallback?.lng]);
  return null;
}

// Dashes say "visiting order", not a walking route.
const DASHES: google.maps.IconSequence[] = [{
  icon: { path: "M 0,-1 0,1", strokeColor: "#257de0", strokeOpacity: 0.85, strokeWeight: 2.5, scale: 3 },
  offset: "0",
  repeat: "14px",
}];

const REJECTED = "Check that the Maps JavaScript API is enabled for GOOGLE_MAPS_BROWSER_KEY and that the key allows this site's address.";

function MapMessage({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="map-canvas map-empty" role="status">
      <div><strong>{title}</strong><div className="small">{detail}</div></div>
    </div>
  );
}

/** Keeps a map failure (bad key, blocked script) from taking the rest of the trip page down with it. */
class MapBoundary extends Component<{ children: ReactNode; rejected: boolean }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error("Map failed:", error);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return this.props.rejected
      ? <MapMessage title="Google Maps rejected the map key" detail={REJECTED} />
      : <MapMessage title="The map couldn't load" detail="The itinerary is unaffected." />;
  }
}

export function TripMap({ apiKey, mapId, stops, center, route, focus, onFocus, emptyNote }: {
  apiKey: string | null;
  mapId: string;
  stops: MapStop[];
  center: LatLng | null;
  route: boolean;
  focus: string | null;
  onFocus: (key: string | null) => void;
  /** Shown over the map when this view has no stops to pin. */
  emptyNote: string | null;
}) {
  const path = useMemo(() => stops.map(({ lat, lng }) => ({ lat, lng })), [stops]);
  const [rejected, setRejected] = useState(false);
  useEffect(() => {
    // Google calls this global when it refuses the key (wrong referrer, API not enabled, no billing).
    // After that the map is disabled and further marker updates throw, so take the map down cleanly.
    const w = window as Window & { gm_authFailure?: () => void };
    const previous = w.gm_authFailure;
    w.gm_authFailure = () => { setRejected(true); previous?.(); };
    return () => { w.gm_authFailure = previous; };
  }, []);

  if (!apiKey) {
    return <MapMessage title="Map unavailable" detail="Set GOOGLE_MAPS_BROWSER_KEY to show this trip on Google Maps." />;
  }
  const start = stops[0] ?? center;
  if (!start) {
    return <MapMessage title="Nothing to pin yet" detail="The places in this trip weren't located on Google Maps." />;
  }

  const focused = stops.find((s) => s.key === focus) ?? null;
  return (
    // The map unmounts inside the boundary, so an error from Google's disabled map during cleanup stays contained.
    <MapBoundary rejected={rejected}>
      {rejected ? <MapMessage title="Google Maps rejected the map key" detail={REJECTED} /> : (
        <APIProvider apiKey={apiKey}>
          <div className="map-wrap">
            <GoogleMap
              className="map-canvas"
              mapId={mapId}
              colorScheme={ColorScheme.FOLLOW_SYSTEM}
              defaultCenter={{ lat: start.lat, lng: start.lng }}
              defaultZoom={12}
              gestureHandling="cooperative"
              disableDefaultUI
              zoomControl
              clickableIcons={false}
              onClick={() => onFocus(null)}
            >
              <FitBounds points={path} fallback={center} />
              {route && path.length > 1 && <Polyline path={path} strokeOpacity={0} icons={DASHES} clickable={false} />}
              {stops.map((s) => {
                const active = s.key === focus;
                return (
                  <AdvancedMarker key={s.key} position={{ lat: s.lat, lng: s.lng }} title={s.name}
                                  zIndex={active ? 1000 : s.kind === "place" ? 2 : 1}
                                  anchorLeft="-50%" anchorTop="-50%" onClick={() => onFocus(s.key)}>
                    <span className={`pin pin-${s.kind}${s.label ? "" : " pin-dot"}${active ? " is-active" : ""}`}>{s.label}</span>
                  </AdvancedMarker>
                );
              })}
              {focused && (
                <InfoWindow position={{ lat: focused.lat, lng: focused.lng }} pixelOffset={[0, -14]}
                            headerContent={<strong className="info-window">{focused.name}</strong>}
                            onCloseClick={() => onFocus(null)}>
                  <div className="info-window">
                    <div>{focused.detail}</div>
                    {focused.rating !== null && <div>★ {focused.rating.toFixed(1)} on Google</div>}
                    <a href={focused.mapsUrl} target="_blank" rel="noopener noreferrer">Open in Google Maps ↗</a>
                  </div>
                </InfoWindow>
              )}
            </GoogleMap>
            {emptyNote && <div className="map-note" role="status">{emptyNote}</div>}
          </div>
        </APIProvider>
      )}
    </MapBoundary>
  );
}
