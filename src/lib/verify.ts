// Checks each recommended place against Google Maps. Language models can misremember names or
// suggest places that have closed, so every place and restaurant is looked up: a match must have
// a similar name and lie near the destination. Unmatched ones stay in the plan but are flagged.

import { placeDetails, placesConfigured, resolveDestination, searchPlace, type ApiPlace } from "./places";
import type { Destination, GoogleMatch, PlanPlace, PlanRestaurant, StoredPlan, TripPlan } from "./schema";

const STOPWORDS = new Set([
  "the", "a", "an", "of", "and", "de", "da", "do", "das", "dos", "del", "la", "le", "les", "el", "los",
  "il", "di", "du", "des", "restaurant", "restaurante", "ristorante", "cafe", "bar",
]);

function tokens(s: string): string[] {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((t) => t && !STOPWORDS.has(t));
}

/** True when two place names plausibly refer to the same place. */
export function namesMatch(wanted: string, found: string): boolean {
  const a = tokens(wanted);
  const b = tokens(found);
  if (!a.length || !b.length) return false;
  const joinedA = a.join(" ");
  const joinedB = b.join(" ");
  if (joinedA.includes(joinedB) || joinedB.includes(joinedA)) return true;
  const setB = new Set(b);
  const shared = a.filter((t) => setB.has(t)).length;
  return shared / Math.min(a.length, b.length) >= 0.5;
}

function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** How far from the destination's center a match may be: the destination's size plus a margin for day trips. */
function maxDistanceKm(dest: Destination): number {
  if (!dest.viewport) return 60;
  const { low, high } = dest.viewport;
  const halfDiagonal = distanceKm(low.latitude, low.longitude, high.latitude, high.longitude) / 2;
  return Math.max(40, halfDiagonal + 40);
}

function toMatch(p: ApiPlace): GoogleMatch | null {
  if (!p.location) return null;
  const photo = p.photos?.[0];
  const author = photo?.authorAttributions?.[0];
  return {
    placeId: p.id,
    name: p.displayName?.text ?? "",
    address: p.formattedAddress ?? null,
    lat: p.location.latitude,
    lng: p.location.longitude,
    rating: p.rating ?? null,
    ratingCount: p.userRatingCount ?? null,
    mapsUrl: p.googleMapsUri ?? null,
    businessStatus: p.businessStatus ?? null,
    photo: photo ? { name: photo.name, author: author?.displayName ?? null, authorUri: author?.uri ?? null } : null,
  };
}

async function findMatch(item: PlanPlace | PlanRestaurant, dest: Destination): Promise<GoogleMatch | null> {
  try {
    const found = await searchPlace(`${item.name}, ${item.neighborhood}, ${dest.name}`, dest);
    const match = found && toMatch(found);
    if (!match || !namesMatch(item.name, match.name)) return null;
    if (distanceKm(dest.lat, dest.lng, match.lat, match.lng) > maxDistanceKm(dest)) return null;
    return match;
  } catch {
    return null; // one failed lookup leaves that item unverified rather than failing the trip
  }
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return results;
}

export async function verifyPlan(plan: TripPlan, dest: Destination | null) {
  if (!dest || !placesConfigured()) {
    return {
      places: plan.places.map((p) => ({ ...p, google: null })),
      restaurants: plan.restaurants.map((r) => ({ ...r, google: null })),
      verification: "skipped" as const,
      checkedAt: null,
    };
  }
  const [places, restaurants] = await Promise.all([
    mapLimit(plan.places, 6, async (p) => ({ ...p, google: await findMatch(p, dest) })),
    mapLimit(plan.restaurants, 6, async (r) => ({ ...r, google: await findMatch(r, dest) })),
  ]);
  return { places, restaurants, verification: "checked" as const, checkedAt: new Date().toISOString() };
}

// Google Maps Platform terms let apps keep place IDs indefinitely but coordinates for at most 30 days,
// so a saved trip's matches are re-fetched by place ID once they are older than that.
const REFRESH_AFTER_MS = 30 * 86_400_000;

export function needsRefresh(plan: StoredPlan): boolean {
  if (plan.verification !== "checked" || !placesConfigured()) return false;
  const at = plan.checkedAt ? Date.parse(plan.checkedAt) : NaN;
  return !(Date.now() - at < REFRESH_AFTER_MS);
}

/** Fresh Google details for every matched place, or null if Google couldn't be reached (try again next time). */
export async function refreshPlan(plan: StoredPlan): Promise<Pick<StoredPlan, "places" | "restaurants" | "destination" | "checkedAt"> | null> {
  let failed = false;
  const refresh = async <T extends { google: GoogleMatch | null }>(item: T): Promise<T> => {
    if (!item.google || failed) return item;
    try {
      const found = await placeDetails(item.google.placeId);
      return { ...item, google: found ? toMatch(found) : null }; // gone from Google: flag it as not found
    } catch {
      failed = true; // stop early: quota, network or key problems affect every call
      return item;
    }
  };
  const dest = plan.destination;
  const [places, restaurants, destination] = await Promise.all([
    mapLimit(plan.places, 6, refresh),
    mapLimit(plan.restaurants, 6, refresh),
    dest?.placeId ? resolveDestination(dest.name, dest.placeId).catch(() => { failed = true; return dest; }) : Promise.resolve(dest),
  ]);
  if (failed) return null;
  return { places, restaurants, destination: destination ?? dest, checkedAt: new Date().toISOString() };
}
