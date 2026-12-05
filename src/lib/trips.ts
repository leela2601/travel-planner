import { query } from "./db";
import type { GooglePhoto, StoredPlan, TripRequest } from "./schema";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Trip = {
  id: string;
  title: string;
  destination: string;
  destination_place_id: string | null;
  start_date: string | null;
  days: number;
  travelers: number;
  budget: number;
  currency: string;
  preferences: { interests: string[]; pace: string; notes: string };
  plan: StoredPlan;
  model: string | null;
  created_at: Date;
};

export type TripSummary = Pick<
  Trip, "id" | "title" | "destination" | "start_date" | "days" | "travelers" | "budget" | "currency" | "created_at"
> & { estimated_total: number; cover: GooglePhoto | null };

export async function createTrip(req: TripRequest, plan: StoredPlan, model: string): Promise<string> {
  const [row] = await query<{ id: string }>(
    `INSERT INTO trips (title, destination, destination_place_id, start_date, days, travelers, budget, currency,
                        preferences, plan, model)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
    [plan.title, req.destination, req.destinationPlaceId, req.startDate, req.days, req.travelers, req.budget,
     req.currency, { interests: req.interests, pace: req.pace, notes: req.notes }, plan, model],
  );
  return row.id;
}

export async function getTrip(id: string): Promise<Trip | null> {
  if (!UUID.test(id)) return null;
  const [row] = await query<Trip>("SELECT * FROM trips WHERE id = $1", [id]);
  return row ?? null;
}

export async function listTrips(limit = 200): Promise<TripSummary[]> {
  return query<TripSummary>(
    `SELECT id, title, destination, start_date, days, travelers, budget, currency, created_at,
            COALESCE((plan->'budget'->>'lodging')::numeric, 0) + COALESCE((plan->'budget'->>'food')::numeric, 0)
              + COALESCE((plan->'budget'->>'activities')::numeric, 0)
              + COALESCE((plan->'budget'->>'local_transport')::numeric, 0)
              + COALESCE((plan->'budget'->>'other')::numeric, 0) AS estimated_total,
            (SELECT p->'google'->'photo' FROM jsonb_array_elements(plan->'places') p
              WHERE p->'google'->'photo'->>'name' IS NOT NULL LIMIT 1) AS cover
       FROM trips ORDER BY created_at DESC LIMIT $1`,
    [limit],
  );
}

/** Merges refreshed Google data into a saved plan; other plan fields (like a new title) are left alone. */
export async function updatePlanMatches(id: string, fresh: Pick<StoredPlan, "places" | "restaurants" | "destination" | "checkedAt">) {
  if (!UUID.test(id)) return;
  await query(
    `UPDATE trips SET plan = plan || jsonb_build_object('places', $2::jsonb, 'restaurants', $3::jsonb,
                                                     'destination', $4::jsonb, 'checkedAt', $5::text),
                      updated_at = now()
      WHERE id = $1`,
    [id, JSON.stringify(fresh.places), JSON.stringify(fresh.restaurants), JSON.stringify(fresh.destination), fresh.checkedAt],
  );
}

export async function renameTrip(id: string, title: string): Promise<boolean> {
  if (!UUID.test(id)) return false;
  const rows = await query(
    `UPDATE trips SET title = $2, plan = jsonb_set(plan, '{title}', to_jsonb($2::text)), updated_at = now()
      WHERE id = $1 RETURNING id`,
    [id, title],
  );
  return rows.length > 0;
}

export async function deleteTrip(id: string): Promise<boolean> {
  if (!UUID.test(id)) return false;
  return (await query("DELETE FROM trips WHERE id = $1 RETURNING id", [id])).length > 0;
}
