import Link from "next/link";
import { money, plural, timeAgo, tripDates } from "@/lib/format";
import type { TripSummary } from "@/lib/trips";

/** A saved trip. The title is the link and stretches over the card; the photo credit stays its own link. */
export function TripCard({ trip }: { trip: TripSummary }) {
  const over = trip.estimated_total > trip.budget;
  const cover = trip.cover;
  return (
    <article className="card trip-card">
      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element -- proxied Google photo
        <img className="trip-cover" alt="" loading="lazy"
             src={`/api/places/photo?${new URLSearchParams({ name: cover.name, w: "480" })}`} />
      ) : (
        <div className="trip-cover-fallback" aria-hidden>{trip.destination.trim().charAt(0).toUpperCase()}</div>
      )}
      <div className="trip-card-body">
        <h3 className="trip-card-title"><Link href={`/trips/${trip.id}`}>{trip.title}</Link></h3>
        <div className="muted small">{trip.destination}</div>
        <div className="muted small">{tripDates(trip.start_date, trip.days)} · {plural(trip.travelers, "traveler")}</div>
        <div className="small">
          <strong className="num">{money(trip.estimated_total, trip.currency)}</strong>{" "}
          <span className="muted">estimated, of a {money(trip.budget, trip.currency)} budget</span>
        </div>
        {over && <div className="flag flag-critical"><span aria-hidden>⚠</span> Over budget</div>}
        <div className="muted small">Saved {timeAgo(trip.created_at)}</div>
        {cover?.author && (
          <div className="photo-credit">
            Photo:{" "}
            {cover.authorUri?.startsWith("https://")
              ? <a href={cover.authorUri} target="_blank" rel="noopener noreferrer">{cover.author}</a>
              : cover.author}
          </div>
        )}
      </div>
    </article>
  );
}
