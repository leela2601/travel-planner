"use client";

import { useMemo, useRef, useState } from "react";
import { dayDate, mapsLink, money, plural } from "@/lib/format";
import type { GoogleMatch, GooglePhoto, PlanItem, StoredPlace, StoredPlan, StoredRestaurant } from "@/lib/schema";
import { BudgetSummary } from "./BudgetSummary";
import { TripMap, type MapStop } from "./TripMap";

export type TripViewData = {
  plan: StoredPlan;
  budget: number;
  currency: string;
  travelers: number;
  days: number;
  startDate: string | null;
  model: string | null;
};

type Ref =
  | { kind: "place"; key: string; item: StoredPlace }
  | { kind: "restaurant"; key: string; item: StoredRestaurant };

const PRICE_LEVELS = ["Cheap eats", "Moderate", "Upscale", "Fine dining"];
const KIND_LABELS: Record<PlanItem["kind"], string> = {
  place: "Visit", restaurant: "Eat", transit: "Transit", lodging: "Stay", free_time: "Free time",
};

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const categoryLabel = (c: string) => capitalize(c.replace(/_/g, " "));

function duration(hours: number): string {
  if (!(hours > 0)) return "";
  if (hours < 1) return `${Math.round(hours * 60)} min`;
  const h = Math.round(hours * 2) / 2;
  return `${h} hr`;
}

function photoSrc(photo: GooglePhoto, width: number) {
  return `/api/places/photo?${new URLSearchParams({ name: photo.name, w: String(width) })}`;
}

/** A Google photo with its required author credit; falls back to a label if the image can't load. */
function Photo({ photo, alt, fallback }: { photo: GooglePhoto | null; alt: string; fallback: string }) {
  const [failed, setFailed] = useState(false);
  if (!photo || failed) return <div className="place-photo-fallback" aria-hidden>{fallback}</div>;
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- proxied Google photo; next/image adds nothing here */}
      <img className="place-photo" src={photoSrc(photo, 640)} alt={alt} loading="lazy"
           onError={() => setFailed(true)}
           ref={(el) => { if (el?.complete && el.naturalWidth === 0) setFailed(true); }} />
      {photo.author && (
        <div className="photo-credit">
          Photo:{" "}
          {photo.authorUri?.startsWith("https://")
            ? <a href={photo.authorUri} target="_blank" rel="noopener noreferrer">{photo.author}</a>
            : photo.author}
        </div>
      )}
    </>
  );
}

function Rating({ google }: { google: GoogleMatch | null }) {
  if (!google || google.rating === null) return null;
  return (
    <div className="rating">
      ★ <strong>{google.rating.toFixed(1)}</strong>
      {google.ratingCount !== null && <> ({google.ratingCount.toLocaleString("en-US")} reviews)</>}
    </div>
  );
}

/** Problems found when the place was looked up on Google Maps: an icon and a label, never color alone. */
function Flags({ google, checked }: { google: GoogleMatch | null; checked: boolean }) {
  if (!checked) return null;
  if (!google) {
    return <div className="flag flag-warning"><span aria-hidden>⚠</span> Not found on Google Maps. Check it before you go.</div>;
  }
  if (google.businessStatus === "CLOSED_PERMANENTLY") {
    return <div className="flag flag-critical"><span aria-hidden>✕</span> Permanently closed, according to Google Maps</div>;
  }
  if (google.businessStatus === "CLOSED_TEMPORARILY") {
    return <div className="flag flag-warning"><span aria-hidden>⚠</span> Temporarily closed, according to Google Maps</div>;
  }
  return null;
}

export function TripView({ trip, mapsKey, mapId }: { trip: TripViewData; mapsKey: string | null; mapId: string }) {
  const { plan, currency } = trip;
  const checked = plan.verification === "checked";
  const [day, setDay] = useState<number | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const mapPanel = useRef<HTMLElement>(null);

  const derived = useMemo(() => {
    const refs = new Map<string, Ref>();
    for (const p of plan.places) refs.set(`place:${p.id}`, { kind: "place", key: `place:${p.id}`, item: p });
    for (const r of plan.restaurants) refs.set(`restaurant:${r.id}`, { kind: "restaurant", key: `restaurant:${r.id}`, item: r });
    const refOf = (i: PlanItem): Ref | null =>
      (i.kind === "place" || i.kind === "restaurant") && i.ref_id ? refs.get(`${i.kind}:${i.ref_id}`) ?? null : null;

    const toStop = (ref: Ref, label: string | null, detail: string): MapStop | null => {
      const g = ref.item.google;
      if (!g) return null;
      return {
        key: ref.key, kind: ref.kind, label, name: ref.item.name, detail, lat: g.lat, lng: g.lng,
        rating: g.rating, mapsUrl: mapsLink(ref.item.name, ref.item.neighborhood, g),
      };
    };

    // Each day's mapped stops, numbered in visiting order; the same numbers appear in the timeline.
    const firstDay = new Map<string, number>();
    const dayStops = new Map<number, MapStop[]>();
    for (const d of plan.days) {
      const stops: MapStop[] = [];
      for (const item of d.items) {
        const ref = refOf(item);
        if (!ref) continue;
        if (!firstDay.has(ref.key)) firstDay.set(ref.key, d.day_number);
        if (stops.some((s) => s.key === ref.key)) continue;
        const stop = toStop(ref, String(stops.length + 1), `Day ${d.day_number} · stop ${stops.length + 1} · ${ref.item.neighborhood}`);
        if (stop) stops.push(stop);
      }
      dayStops.set(d.day_number, stops);
    }

    const allStops: MapStop[] = [];
    for (const ref of refs.values()) {
      const when = firstDay.get(ref.key);
      const what = ref.kind === "place" ? categoryLabel(ref.item.category) : ref.item.cuisine;
      const stop = toStop(ref, null, [what, ref.item.neighborhood, when ? `Day ${when}` : null].filter(Boolean).join(" · "));
      if (stop) allStops.push(stop);
    }

    const all = [...plan.places, ...plan.restaurants];
    return {
      refOf, firstDay, dayStops, allStops,
      unmatched: checked ? all.filter((x) => !x.google).length : 0,
      closed: all.filter((x) => x.google?.businessStatus === "CLOSED_PERMANENTLY").length,
      total: all.length,
    };
  }, [plan, checked]);

  const stops = day === null ? derived.allStops : derived.dayStops.get(day) ?? [];
  const center = plan.destination ? { lat: plan.destination.lat, lng: plan.destination.lng } : null;

  function show(key: string, onDay: number | null) {
    setDay(onDay);
    setFocus(key);
    // On narrow screens the map sits above the itinerary: bring it into view.
    if (window.matchMedia("(max-width: 1000px)").matches) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      mapPanel.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    }
  }

  function pickDay(n: number | null) {
    setDay(n);
    const next = n === null ? derived.allStops : derived.dayStops.get(n) ?? [];
    if (!next.some((s) => s.key === focus)) setFocus(null);
  }


  return (
    <div className="trip-layout">
      <div className="trip-main">
        <div className="overview">
          <BudgetSummary budget={plan.budget} limit={trip.budget} currency={currency} travelers={trip.travelers} />
          <section className="card">
            <h2>Where to stay</h2>
            <div className="stay-area">{plan.where_to_stay.area}</div>
            <p className="muted" style={{ margin: "0 0 12px" }}>{plan.where_to_stay.why}</p>
            <div className="small">
              About <strong>{money(plan.where_to_stay.nightly_cost, currency)}</strong> a night for the group
            </div>
            <a className="link small" href={mapsLink(`Hotels in ${plan.where_to_stay.area}`, plan.destination?.name ?? "", null)}
               target="_blank" rel="noopener noreferrer" style={{ display: "inline-block", marginTop: 10 }}>
              Find hotels on Google Maps ↗
            </a>
          </section>
        </div>

        {!checked && (
          <div className="banner small" style={{ marginTop: 16 }}>
            <strong className="flag-warning"><span aria-hidden>⚠</span> Not checked on Google Maps.</strong>{" "}
            When this trip was planned there was no Google Maps key, or the destination couldn&apos;t be found, so names,
            prices and opening days come straight from the AI. Double-check them before you book.
          </div>
        )}
        {checked && (derived.unmatched > 0 || derived.closed > 0) && (
          <div className="banner small" style={{ marginTop: 16 }}>
            <strong className="flag-warning"><span aria-hidden>⚠</span> Some stops need a check.</strong>{" "}
            {derived.unmatched > 0 && <>{derived.unmatched} of {derived.total} couldn&apos;t be found on Google Maps. </>}
            {derived.closed > 0 && <>{plural(derived.closed, "stop")} {derived.closed === 1 ? "is" : "are"} marked permanently closed. </>}
            They&apos;re flagged below.
          </div>
        )}

        <section className="section" id="itinerary">
          <div className="section-head">
            <h2>Day by day</h2>
            {derived.allStops.length > 0 && <span className="muted small">Select a stop to see it on the map</span>}
          </div>
          {plan.days.map((d, index) => {
            const numbers = new Map((derived.dayStops.get(d.day_number) ?? []).map((s) => [s.key, s.label]));
            const spend = d.items.reduce((sum, i) => sum + Math.max(0, i.cost), 0);
            const date = dayDate(trip.startDate, index);
            return (
              <article key={d.day_number} className="card day" aria-labelledby={`day-${d.day_number}`}>
                <div className="day-head">
                  <h3 id={`day-${d.day_number}`}><span className="day-label">Day {d.day_number}</span>{d.theme}</h3>
                  <span className="muted small">
                    {[date, d.area, spend > 0 ? `${money(spend, currency)} for the day` : null].filter(Boolean).join(" · ")}
                  </span>
                </div>
                <ol className="timeline">
                  {d.items.map((item, i) => {
                    const ref = derived.refOf(item);
                    const google = ref?.item.google ?? null;
                    const number = ref ? numbers.get(ref.key) ?? null : null;
                    const clickable = Boolean(ref && google);
                    const active = clickable && focus === ref!.key && (day === null || day === d.day_number);
                    const kind = ref?.kind === "restaurant" ? capitalize(ref.item.meal) : KIND_LABELS[item.kind];
                    return (
                      <li key={i} className={`tl-item${active ? " is-active" : ""}`} data-clickable={clickable || undefined}
                          onClick={clickable ? () => show(ref!.key, d.day_number) : undefined}>
                        <span className="tl-time">{item.time}</span>
                        <span className="tl-mark">
                          {number
                            ? <span className={`tl-num pin-${ref!.kind}`} aria-hidden>{number}</span>
                            : <span className={`dot ${ref ? `dot-${ref.kind}` : "dot-neutral"}`} aria-hidden />}
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <div>
                            <span className="tl-kind">{kind}</span>
                            {clickable
                              ? <button type="button" className="tl-link" aria-label={`${item.title}: show on map`}>{item.title}</button>
                              : <span className="tl-title">{item.title}</span>}
                          </div>
                          {item.details && <div className="tl-details">{item.details}</div>}
                          {ref && <Flags google={google} checked={checked} />}
                        </div>
                        <span className="tl-cost">{item.cost > 0 ? money(item.cost, currency) : item.kind === "place" ? "Free" : ""}</span>
                      </li>
                    );
                  })}
                </ol>
              </article>
            );
          })}
        </section>

        {plan.places.length > 0 && (
          <section className="section" id="places">
            <div className="section-head">
              <h2>Places to visit</h2>
              <span className="muted small">{plural(plan.places.length, "place")}</span>
            </div>
            <div className="card-grid">
              {plan.places.map((p) => {
                const key = `place:${p.id}`;
                return (
                  <article key={p.id} className={`card place-card${focus === key ? " is-active" : ""}`}>
                    <Photo photo={p.google?.photo ?? null} alt={p.name} fallback={categoryLabel(p.category)} />
                    <div className="place-body">
                      <div className="place-name">{p.name}</div>
                      <div className="place-sub">{categoryLabel(p.category)} · {p.neighborhood}</div>
                      <Rating google={p.google} />
                      <div>{p.description}</div>
                      <div className="place-facts">
                        <span>{p.cost_per_person > 0 ? `${money(p.cost_per_person, currency)} per person` : "Free"}</span>
                        {duration(p.duration_hours) && <span>{duration(p.duration_hours)}</span>}
                        {p.best_time && <span>{p.best_time}</span>}
                      </div>
                      {p.booking_tip && <div className="small"><strong>Booking:</strong> {p.booking_tip}</div>}
                      <Flags google={p.google} checked={checked} />
                      <div className="place-links">
                        <a className="link" href={mapsLink(p.name, p.neighborhood, p.google)} target="_blank" rel="noopener noreferrer">
                          Google Maps ↗
                        </a>
                        {p.google && (
                          <button type="button" className="link-btn" onClick={() => show(key, derived.firstDay.get(key) ?? null)}>
                            Show on map
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {plan.restaurants.length > 0 && (
          <section className="section" id="restaurants">
            <div className="section-head">
              <h2>Where to eat</h2>
              <span className="muted small">{plural(plan.restaurants.length, "restaurant")}</span>
            </div>
            <div className="card-grid">
              {plan.restaurants.map((r) => {
                const key = `restaurant:${r.id}`;
                const level = PRICE_LEVELS[Math.min(4, Math.max(1, r.price_level)) - 1];
                return (
                  <article key={r.id} className={`card place-card${focus === key ? " is-active" : ""}`}>
                    <Photo photo={r.google?.photo ?? null} alt={r.name} fallback={r.cuisine} />
                    <div className="place-body">
                      <div className="place-name">{r.name}</div>
                      <div className="place-sub">{r.cuisine} · {r.neighborhood}</div>
                      <Rating google={r.google} />
                      <div>{r.description}</div>
                      <div className="place-facts">
                        <span>{level}</span>
                        {r.cost_per_person > 0 && <span>About {money(r.cost_per_person, currency)} per person</span>}
                        <span>{capitalize(r.meal)}</span>
                      </div>
                      {r.must_try && <div className="small"><strong>Try:</strong> {r.must_try}</div>}
                      <Flags google={r.google} checked={checked} />
                      <div className="place-links">
                        <a className="link" href={mapsLink(r.name, r.neighborhood, r.google)} target="_blank" rel="noopener noreferrer">
                          Google Maps ↗
                        </a>
                        {r.google && (
                          <button type="button" className="link-btn" onClick={() => show(key, derived.firstDay.get(key) ?? null)}>
                            Show on map
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {plan.tips.length > 0 && (
          <section className="section" id="tips">
            <div className="section-head"><h2>Good to know</h2></div>
            <div className="card">
              <ul className="tips">{plan.tips.map((t, i) => <li key={i}>{t}</li>)}</ul>
            </div>
          </section>
        )}

        <p className="attribution">
          Planned by AI{trip.model ? ` (${trip.model})` : ""}. Costs are estimates; confirm opening hours, prices and bookings
          before you go.{checked && " Locations, ratings and photos from Google Maps."}
        </p>
      </div>

      <aside className="map-panel" ref={mapPanel} aria-label="Map">
        <div className="day-tabs" role="group" aria-label="Show on the map">
          <button type="button" className="day-tab" aria-pressed={day === null} onClick={() => pickDay(null)}>All days</button>
          {plan.days.map((d) => (
            <button key={d.day_number} type="button" className="day-tab" aria-pressed={day === d.day_number}
                    onClick={() => pickDay(d.day_number)}>
              Day {d.day_number}
            </button>
          ))}
        </div>
        <TripMap apiKey={mapsKey} mapId={mapId} stops={stops} center={center} route={day !== null}
                 focus={focus} onFocus={setFocus}
                 emptyNote={stops.length > 0 ? null : day === null ? "No stops could be placed on the map" : "No mapped stops on this day"} />
        <div className="map-legend">
          <span><span className="dot dot-place" aria-hidden />Places</span>
          <span><span className="dot dot-restaurant" aria-hidden />Restaurants</span>
          <span>{day === null ? "Pick a day to see its route" : "Numbers follow the day's order; dashed lines aren't walking routes"}</span>
        </div>
      </aside>
    </div>
  );
}
