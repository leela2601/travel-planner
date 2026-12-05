// Google Places API (New), called from the server with GOOGLE_MAPS_API_KEY.
// https://developers.google.com/maps/documentation/places/web-service/op-overview

import type { Destination } from "./schema";

const BASE = process.env.GOOGLE_PLACES_API_BASE ?? "https://places.googleapis.com/v1"; // overridable for tests

export function placesConfigured(): boolean {
  return Boolean(process.env.GOOGLE_MAPS_API_KEY);
}

export class PlacesError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

type LatLng = { latitude: number; longitude: number };

export type ApiPlace = {
  id: string;
  displayName?: { text: string };
  formattedAddress?: string;
  location?: LatLng;
  viewport?: { low: LatLng; high: LatLng };
  rating?: number;
  userRatingCount?: number;
  googleMapsUri?: string;
  businessStatus?: string;
  photos?: { name: string; authorAttributions?: { displayName?: string; uri?: string }[] }[];
};

async function call<T>(path: string, init: { method: "GET" | "POST"; body?: unknown; fieldMask?: string }): Promise<T> {
  const headers: Record<string, string> = { "X-Goog-Api-Key": process.env.GOOGLE_MAPS_API_KEY ?? "" };
  if (init.fieldMask) headers["X-Goog-FieldMask"] = init.fieldMask;
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${BASE}${path}`, {
    method: init.method,
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const message = (data as { error?: { message?: string } } | null)?.error?.message;
    throw new PlacesError(`Google Places: ${message ?? `request failed (${res.status})`}`, res.status);
  }
  return data as T;
}

export type Suggestion = { placeId: string; main: string; secondary: string | null };

/** Destination suggestions while typing: cities, regions and countries only. */
export async function autocompleteDestinations(input: string, sessionToken: string): Promise<Suggestion[]> {
  const data = await call<{
    suggestions?: {
      placePrediction?: {
        placeId: string;
        text?: { text: string };
        structuredFormat?: { mainText?: { text: string }; secondaryText?: { text: string } };
      };
    }[];
  }>("/places:autocomplete", {
    method: "POST",
    body: { input, sessionToken, includedPrimaryTypes: ["(regions)"], languageCode: "en" },
  });
  return (data.suggestions ?? []).flatMap(({ placePrediction: p }) =>
    p
      ? [{
          placeId: p.placeId,
          main: p.structuredFormat?.mainText?.text ?? p.text?.text ?? "",
          secondary: p.structuredFormat?.secondaryText?.text ?? null,
        }]
      : [],
  );
}

const DESTINATION_FIELDS = "id,displayName,formattedAddress,location,viewport,googleMapsUri";

function toDestination(p: ApiPlace): Destination | null {
  if (!p.location) return null;
  return {
    name: p.displayName?.text ?? p.formattedAddress ?? "",
    address: p.formattedAddress ?? null,
    placeId: p.id,
    lat: p.location.latitude,
    lng: p.location.longitude,
    viewport: p.viewport ?? null,
    mapsUrl: p.googleMapsUri ?? null,
  };
}

/** The destination's location and extent: from the picked suggestion, or by searching the typed text. */
export async function resolveDestination(text: string, placeId: string | null, sessionToken?: string) {
  if (placeId && /^[A-Za-z0-9_-]+$/.test(placeId)) {
    const qs = sessionToken ? `?sessionToken=${encodeURIComponent(sessionToken)}&languageCode=en` : "?languageCode=en";
    return toDestination(await call<ApiPlace>(`/places/${placeId}${qs}`, { method: "GET", fieldMask: DESTINATION_FIELDS }));
  }
  const data = await call<{ places?: ApiPlace[] }>("/places:searchText", {
    method: "POST",
    body: { textQuery: text, pageSize: 1, languageCode: "en" },
    fieldMask: DESTINATION_FIELDS.split(",").map((f) => `places.${f}`).join(","),
  });
  return data.places?.[0] ? toDestination(data.places[0]) : null;
}

const MATCH_FIELDS = [
  "id", "displayName", "formattedAddress", "location", "rating", "userRatingCount",
  "googleMapsUri", "businessStatus", "photos",
].map((f) => `places.${f}`).join(",");

/** Best Google Maps match for a place name, biased toward the destination. */
export async function searchPlace(textQuery: string, dest: Destination): Promise<ApiPlace | null> {
  const locationBias = dest.viewport
    ? { rectangle: dest.viewport }
    : { circle: { center: { latitude: dest.lat, longitude: dest.lng }, radius: 50_000 } };
  const data = await call<{ places?: ApiPlace[] }>("/places:searchText", {
    method: "POST",
    body: { textQuery, pageSize: 1, languageCode: "en", locationBias },
    fieldMask: MATCH_FIELDS,
  });
  return data.places?.[0] ?? null;
}

/** Current details for a stored place ID; null when Google no longer knows the place. */
export async function placeDetails(placeId: string): Promise<ApiPlace | null> {
  if (!/^[A-Za-z0-9_-]+$/.test(placeId)) return null;
  try {
    return await call<ApiPlace>(`/places/${placeId}?languageCode=en`, {
      method: "GET",
      fieldMask: MATCH_FIELDS.replace(/places\./g, ""),
    });
  } catch (err) {
    if (err instanceof PlacesError && err.status === 404) return null;
    throw err;
  }
}

export const PHOTO_NAME = /^places\/[A-Za-z0-9_-]+\/photos\/[A-Za-z0-9_-]+$/;

/** Short-lived public URL for a place photo (asked for without a redirect, so the key never follows it). */
export async function photoUrl(name: string, maxWidthPx: number): Promise<string> {
  if (!PHOTO_NAME.test(name)) throw new PlacesError("Invalid photo name.", 400);
  const data = await call<{ photoUri?: string }>(
    `/${name}/media?maxWidthPx=${maxWidthPx}&skipHttpRedirect=true`,
    { method: "GET" },
  );
  if (!data.photoUri) throw new PlacesError("Google Places returned no photo.", 502);
  return data.photoUri;
}
