import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { PlannerForm, type PlannerValues } from "@/components/PlannerForm";
import { TripCard } from "@/components/TripCard";
import { placesConfigured } from "@/lib/places";
import { openaiConfigured } from "@/lib/planner";
import { CURRENCIES, INTERESTS, PACES } from "@/lib/schema";
import { getTrip, listTrips, type Trip, type TripSummary } from "@/lib/trips";

export const dynamic = "force-dynamic";

const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T => list.includes(v as T);

/** "Plan again": start from a saved trip's request. Past start dates are dropped. */
function prefill(trip: Trip): Partial<PlannerValues> {
  const today = new Date().toISOString().slice(0, 10);
  return {
    destination: trip.destination,
    destinationPlaceId: trip.destination_place_id,
    days: trip.days,
    startDate: trip.start_date && trip.start_date >= today ? trip.start_date : "",
    travelers: trip.travelers,
    budget: String(trip.budget),
    ...(isOneOf(CURRENCIES, trip.currency) ? { currency: trip.currency } : {}),
    interests: (trip.preferences?.interests ?? []).filter((i) => isOneOf(INTERESTS, i)),
    ...(isOneOf(PACES, trip.preferences?.pace) ? { pace: trip.preferences.pace } : {}),
    notes: trip.preferences?.notes ?? "",
  };
}

export default async function Home({ searchParams }: { searchParams: Promise<{ from?: string | string[] }> }) {
  const { from } = await searchParams;
  const fromId = typeof from === "string" ? from : null;

  let recent: TripSummary[] = [];
  let source: Trip | null = null;
  let dbError = false;
  try {
    [recent, source] = await Promise.all([listTrips(3), fromId ? getTrip(fromId) : Promise.resolve(null)]);
  } catch (err) {
    console.error("Database unavailable:", err);
    dbError = true;
  }

  const openaiReady = openaiConfigured();
  const setup = [
    !openaiReady && <>Set <code>OPENAI_API_KEY</code> to start planning trips.</>,
    !placesConfigured() && <>Set <code>GOOGLE_MAPS_API_KEY</code> to get destination suggestions and check places on Google Maps.</>,
    !process.env.GOOGLE_MAPS_BROWSER_KEY && <>Set <code>GOOGLE_MAPS_BROWSER_KEY</code> to show trips on a map.</>,
    dbError && <>Can&apos;t reach the database, so trips can&apos;t be saved. Check <code>DATABASE_URL</code> and run <code>npm run db:migrate</code>.</>,
  ].filter(Boolean);

  return (
    <AppShell>
      <div className="hero">
        {source ? (
          <>
            <h1>Plan again</h1>
            <p>Starting from &ldquo;{source.title}&rdquo;. Change anything you like.</p>
          </>
        ) : (
          <>
            <h1>Where to next?</h1>
            <p>Pick a destination and a budget. Get places to see, where to eat and a day-by-day plan, checked against Google Maps.</p>
          </>
        )}
      </div>

      {setup.length > 0 && (
        <div className="planner">
          <div className="banner small" role="note">
            <strong>Setup</strong>
            <ul className="setup-list">{setup.map((s, i) => <li key={i}>{s}</li>)}</ul>
          </div>
        </div>
      )}

      <PlannerForm key={source?.id ?? "new"} initial={source ? prefill(source) : undefined} openaiReady={openaiReady && !dbError} />

      {recent.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2>Recent trips</h2>
            <Link className="link small" href="/trips">See all</Link>
          </div>
          <div className="trip-grid">{recent.map((t) => <TripCard key={t.id} trip={t} />)}</div>
        </section>
      )}
    </AppShell>
  );
}
