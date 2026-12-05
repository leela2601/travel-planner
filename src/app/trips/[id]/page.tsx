import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { AppShell } from "@/components/AppShell";
import { TripHeader } from "@/components/TripHeader";
import { TripView } from "@/components/TripView";
import { money, plural, tripDates } from "@/lib/format";
import { getTrip, updatePlanMatches } from "@/lib/trips";
import { needsRefresh, refreshPlan } from "@/lib/verify";

export const dynamic = "force-dynamic";

const load = cache(getTrip);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const trip = await load((await params).id);
  return { title: trip ? `${trip.title} · Trip Planner` : "Trip not found · Trip Planner" };
}

export default async function TripPage({ params }: { params: Promise<{ id: string }> }) {
  const trip = await load((await params).id);
  if (!trip) notFound();

  let plan = trip.plan;
  if (needsRefresh(plan)) {
    const fresh = await refreshPlan(plan);
    if (fresh) {
      plan = { ...plan, ...fresh };
      await updatePlanMatches(trip.id, fresh).catch((err) => console.error("Could not save refreshed places:", err));
    }
  }

  const pace = trip.preferences?.pace;
  const meta = [
    plan.destination?.name ?? trip.destination,
    tripDates(trip.start_date, trip.days),
    ...(trip.start_date ? [plural(trip.days, "day")] : []),
    plural(trip.travelers, "traveler"),
    `Budget ${money(trip.budget, trip.currency)}`,
    ...(pace ? [`${pace.charAt(0).toUpperCase()}${pace.slice(1)} pace`] : []),
  ];

  return (
    <AppShell>
      <TripHeader id={trip.id} title={trip.title} meta={meta} summary={plan.summary} />
      <TripView
        trip={{
          plan, budget: trip.budget, currency: trip.currency, travelers: trip.travelers,
          days: trip.days, startDate: trip.start_date, model: trip.model,
        }}
        mapsKey={process.env.GOOGLE_MAPS_BROWSER_KEY || null}
        mapId={process.env.GOOGLE_MAPS_MAP_ID || "DEMO_MAP_ID"}
      />
    </AppShell>
  );
}
