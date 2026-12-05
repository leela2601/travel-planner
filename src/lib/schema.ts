import { z } from "zod";

// ---------------------------------------------------------------------------
// What the traveler asks for
// ---------------------------------------------------------------------------

export const CURRENCIES = ["USD", "EUR", "GBP", "INR", "JPY", "AUD", "CAD", "SGD", "AED", "CHF", "THB", "MXN"] as const;
export const INTERESTS = [
  "food", "culture", "history", "art", "nature", "beaches",
  "nightlife", "shopping", "adventure", "family", "relaxation", "photography",
] as const;
export const PACES = ["relaxed", "balanced", "packed"] as const;

export const TripRequest = z.object({
  destination: z.string().trim().min(2, "Enter a destination.").max(120),
  destinationPlaceId: z.string().max(300).nullable().default(null),
  days: z.number().int().min(1, "Plan at least 1 day.").max(14, "Plan at most 14 days."),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine((s) => !Number.isNaN(Date.parse(s)), "Invalid start date.")
    .nullable()
    .default(null),
  travelers: z.number().int().min(1).max(12),
  budget: z.number().positive("Enter a budget.").max(10_000_000),
  currency: z.enum(CURRENCIES),
  interests: z.array(z.enum(INTERESTS)).max(INTERESTS.length).default([]),
  pace: z.enum(PACES).default("balanced"),
  notes: z.string().trim().max(500).default(""),
});
export type TripRequest = z.infer<typeof TripRequest>;

// ---------------------------------------------------------------------------
// What the model returns (OpenAI structured output: every field required, nullable when optional)
// ---------------------------------------------------------------------------

export const PLACE_CATEGORIES = [
  "landmark", "museum", "gallery", "park", "garden", "viewpoint", "neighborhood", "market",
  "beach", "religious_site", "experience", "tour", "shopping", "nightlife", "entertainment", "other",
] as const;

export const PlanPlace = z.object({
  id: z.string().describe('Short unique id: "p1", "p2", …'),
  name: z.string().describe("The place's official name, spelled exactly as on Google Maps"),
  category: z.enum(PLACE_CATEGORIES),
  neighborhood: z.string().describe("Neighborhood or area within the destination"),
  description: z.string().describe("One or two sentences: what it is and why it suits this traveler"),
  cost_per_person: z.number().describe("Typical entry cost per adult in the trip currency; 0 if free"),
  duration_hours: z.number().describe("Typical visit length in hours"),
  best_time: z.string().describe('When to go, e.g. "Weekday mornings, before the tour buses"'),
  booking_tip: z.string().nullable().describe("Ticket or reservation advice, or null"),
});

export const PlanRestaurant = z.object({
  id: z.string().describe('Short unique id: "r1", "r2", …'),
  name: z.string().describe("The restaurant's official name, spelled exactly as on Google Maps"),
  cuisine: z.string(),
  neighborhood: z.string(),
  description: z.string().describe("One or two sentences on what makes it worth the visit"),
  price_level: z.number().int().describe("1 = cheap eats, 2 = moderate, 3 = upscale, 4 = fine dining"),
  cost_per_person: z.number().describe("Typical spend per person for one meal, in the trip currency"),
  meal: z.enum(["breakfast", "lunch", "dinner", "snack", "drinks"]),
  must_try: z.string().nullable().describe("Signature dish or drink, or null"),
});

export const ITEM_KINDS = ["place", "restaurant", "transit", "lodging", "free_time"] as const;

export const PlanItem = z.object({
  time: z.string().describe("Start time, 24-hour HH:MM, local time"),
  kind: z.enum(ITEM_KINDS),
  ref_id: z.string().nullable().describe("For kind place or restaurant: its id from places or restaurants. Otherwise null"),
  title: z.string(),
  details: z.string().describe("What to do and practical notes; for transit, the mode and travel time"),
  cost: z.number().describe("Cost for the whole group in the trip currency; 0 if free"),
});

export const PlanDay = z.object({
  day_number: z.number().int(),
  theme: z.string().describe('Short title for the day, e.g. "Old town and river views"'),
  area: z.string().describe("Main neighborhood(s) for the day"),
  items: z.array(PlanItem),
});

export const TripPlan = z.object({
  title: z.string().describe('An inviting trip title, e.g. "Four Days of Tiles, Trams and Pastries"'),
  summary: z.string().describe("Two or three sentences describing the trip"),
  where_to_stay: z.object({
    area: z.string(),
    why: z.string(),
    nightly_cost: z.number().describe("Typical cost per night for the whole group, in the trip currency"),
  }),
  budget: z
    .object({
      lodging: z.number(),
      food: z.number(),
      activities: z.number(),
      local_transport: z.number(),
      other: z.number(),
      notes: z.string().describe("How the plan fits the budget, and where to save or splurge"),
    })
    .describe("Estimated totals for the whole group and the whole trip, in the trip currency"),
  places: z.array(PlanPlace),
  restaurants: z.array(PlanRestaurant),
  days: z.array(PlanDay),
  tips: z.array(z.string()).describe("Practical local tips: transport passes, etiquette, tipping, scams"),
});

export type PlanPlace = z.infer<typeof PlanPlace>;
export type PlanRestaurant = z.infer<typeof PlanRestaurant>;
export type PlanItem = z.infer<typeof PlanItem>;
export type PlanDay = z.infer<typeof PlanDay>;
export type TripPlan = z.infer<typeof TripPlan>;

// ---------------------------------------------------------------------------
// What we store: the plan, with each place checked against Google Maps
// ---------------------------------------------------------------------------

export type GooglePhoto = { name: string; author: string | null; authorUri: string | null };

export type GoogleMatch = {
  placeId: string;
  name: string;
  address: string | null;
  lat: number;
  lng: number;
  rating: number | null;
  ratingCount: number | null;
  mapsUrl: string | null;
  businessStatus: string | null;
  photo: GooglePhoto | null;
};

export type Destination = {
  name: string;
  address: string | null;
  placeId: string | null;
  lat: number;
  lng: number;
  viewport: { low: { latitude: number; longitude: number }; high: { latitude: number; longitude: number } } | null;
  mapsUrl: string | null;
};

export type StoredPlace = PlanPlace & { google: GoogleMatch | null };
export type StoredRestaurant = PlanRestaurant & { google: GoogleMatch | null };

export type StoredPlan = Omit<TripPlan, "places" | "restaurants"> & {
  places: StoredPlace[];
  restaurants: StoredRestaurant[];
  destination: Destination | null;
  /** "checked" when places were looked up on Google Maps; "skipped" when there was no key or no destination match. */
  verification: "checked" | "skipped";
  /** When the Google matches were last fetched (ISO time). Google's terms limit how long coordinates may be kept. */
  checkedAt?: string | null;
};

export function estimatedTotal(budget: TripPlan["budget"]): number {
  return budget.lodging + budget.food + budget.activities + budget.local_transport + budget.other;
}
