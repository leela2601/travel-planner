import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { TripCard } from "@/components/TripCard";
import { plural } from "@/lib/format";
import { listTrips, type TripSummary } from "@/lib/trips";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My trips · Trip Planner" };

export default async function TripsPage() {
  let trips: TripSummary[] = [];
  let dbError = false;
  try {
    trips = await listTrips();
  } catch (err) {
    console.error("Database unavailable:", err);
    dbError = true;
  }

  return (
    <AppShell>
      <div className="page-head">
        <h1>My trips</h1>
        {trips.length > 0 && <span className="muted">{plural(trips.length, "saved trip")}</span>}
      </div>
      {dbError ? (
        <div className="card empty" role="alert">
          <h2>Can&apos;t load your trips</h2>
          <p>The database isn&apos;t reachable. Check <code>DATABASE_URL</code> and run <code>npm run db:migrate</code>.</p>
        </div>
      ) : trips.length === 0 ? (
        <div className="card empty">
          <h2>No trips yet</h2>
          <p>Plan your first trip: pick a destination and a budget, and it&apos;s saved here automatically.</p>
          <Link className="btn btn-primary" href="/">Plan a trip</Link>
        </div>
      ) : (
        <div className="trip-grid">{trips.map((t) => <TripCard key={t.id} trip={t} />)}</div>
      )}
    </AppShell>
  );
}
