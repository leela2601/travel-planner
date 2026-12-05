# Trip Planner

An AI travel planner. Pick a destination and a budget, and it writes a complete trip: where to stay, places to
visit, restaurants, a day-by-day itinerary with times and costs, and local tips. Every place is checked against
Google Maps and shown on a map, and every trip is saved so you can come back to it.

Built with **Next.js 15** (App Router), the **OpenAI API** (Responses API with structured outputs),
**Google Maps Platform** (Places API (New) and the Maps JavaScript API) and **PostgreSQL**.

## What it does

- **Plan.** Type a destination; suggestions come from Google (cities, regions and countries only). Set a
  budget and currency, a trip length of 1–14 days, the number of travelers, an optional start date, your
  interests, a pace and any notes ("vegetarian", "traveling with a toddler").
- **Generate.** The model returns a plan that must match a JSON schema, so every trip has the same shape.
  Progress streams live while it writes: "Added Jerónimos Monastery", "Day 2 of 4 — Belém's monuments".
- **Check.** Each place and restaurant is looked up on Google Maps near the destination. Matches get
  coordinates, a rating, a photo and a Maps link. Anything Google can't find, or lists as closed, is flagged
  in the itinerary rather than silently kept.
- **See it.** The estimated cost against your budget, per person and by category (lodging, food, activities,
  getting around, other), with a table view. The itinerary is grouped by day; select a stop to see it on the
  map. Each day's stops are numbered in visiting order, on the map and in the timeline.
- **Save.** Trips are saved automatically. *My trips* lists them; you can rename or delete a trip, or use
  *Plan again* to start a new one from the same settings.

## Quick start

Requirements: Node.js 20 or later and PostgreSQL 13 or later.

```bash
npm install
cp .env.example .env        # then fill in the keys (see below)
createdb travel             # or point DATABASE_URL at any database
npm run db:migrate
npm run dev                 # http://localhost:3000
```

`npm run db:migrate` is safe to run again; it only creates what's missing.

## Configuration

All settings live in `.env` (see `.env.example`).

| Variable | Needed for | Notes |
| --- | --- | --- |
| `DATABASE_URL` | Saving trips | e.g. `postgres://postgres@localhost:5432/travel` |
| `OPENAI_API_KEY` | Planning | Without it the form is disabled. |
| `OPENAI_MODEL` | | Default `gpt-6.1-sol`. `gpt-6-luna` is cheaper; `gpt-6-astra` is the most capable. |
| `OPENAI_REASONING_EFFORT` | | Default `low`. Leave empty for models without reasoning. |
| `GOOGLE_MAPS_API_KEY` | Suggestions, checking places, photos | Server-side only. |
| `GOOGLE_MAPS_BROWSER_KEY` | The map | Read at runtime and given to the browser. |
| `GOOGLE_MAPS_MAP_ID` | The map | `DEMO_MAP_ID` works for development. |
| `APP_PASSWORD` | Signing in | Required in production. |

Until the keys are set, the home page says which ones are missing.

### Google Maps Platform setup

1. In the [Google Cloud console](https://console.cloud.google.com/google/maps-apis), create a project with
   billing enabled.
2. Enable **Places API (New)** and **Maps JavaScript API**.
3. Create two API keys:
   - **Server key** → `GOOGLE_MAPS_API_KEY`. Restrict it to *Places API (New)*. It never reaches the
     browser: suggestions, place checks and photos all go through this app's server.
   - **Browser key** → `GOOGLE_MAPS_BROWSER_KEY`. Restrict it to *Maps JavaScript API* and to your site's
     address (*HTTP referrers*, e.g. `https://trips.example.com/*` and `http://localhost:3000/*`). This key
     is public by design.
4. For production, create a map ID (*Map management*) and set `GOOGLE_MAPS_MAP_ID`. The map's markers need
   one, and `DEMO_MAP_ID` is for development only.

If Google refuses the browser key (wrong referrer, API not enabled), the map shows that instead of failing.

## How place checking works

For every place and restaurant the model suggests, the server runs a Places Text Search for
`"<name>, <neighborhood>, <destination>"`, biased to the destination's area. The top result is accepted only
if both of these hold:

- **The names agree.** It compares words, ignoring accents, case and filler words like "the" or "restaurante".
- **It's in the right place.** It must lie within the destination's area, plus 40 km for day trips.

Results that fail either test are kept in the plan but flagged as *Not found on Google Maps*. Places Google
lists as permanently or temporarily closed are flagged too. Without `GOOGLE_MAPS_API_KEY`, trips are still
planned but nothing is checked, and the trip page says so.

The model is told to use the exact names Google Maps uses, to keep each day within one area, to respect
opening days, and to keep the total within the budget. Links to Google Maps always come from Google's own
data or are built as searches; the app never shows a URL written by the model.

## Costs

Both APIs bill per use. Set budgets and quotas in each console.

- **OpenAI.** A trip is roughly 1–2k input tokens and 4–15k output tokens (longer trips write more). At the
  listed price for `gpt-6.1-sol` ($2 input / $10 output per million tokens) that's about 5–15 cents a trip.
  See [OpenAI pricing](https://developers.openai.com/api/docs/pricing).
- **Google.** Planning a trip makes one Text Search request per place and restaurant (usually 15–25), plus
  autocomplete while typing and one Place Details request for the destination. Field masks keep each request
  to the fields the app uses. Photos are fetched as they're viewed; the map loads are billed as Maps
  JavaScript API loads. See [Google Maps Platform pricing](https://mapsplatform.google.com/pricing/).

## Saved Google data

Each saved trip stores, for every matched place, its Google place ID, coordinates, rating and a photo
reference. Google's terms allow keeping place IDs indefinitely but coordinates for at most 30 days. So when a
trip is opened more than 30 days after its places were last checked, the app fetches them again by place ID
and saves the fresh copy. Photos themselves are never stored. Review the
[Google Maps Platform terms](https://cloud.google.com/maps-platform/terms) for your own use, especially before
offering the app to other people.

## Security

- The app is single-user, behind one password (`APP_PASSWORD`). In production it refuses to run without one
  (every page returns 503), so a deployment can't spend your API credits by accident.
- Sign-in is throttled: after 10 wrong passwords in 15 minutes, sign-in is locked until the window passes.
- The session cookie is `HttpOnly`, `SameSite=Lax` and, in production, `Secure`. Serve the app over HTTPS.
- The server key stays on the server; photos are proxied through `/api/places/photo`.

## Deploying

Any Node.js host works (Vercel, Render, Fly.io, a VPS). Set the environment variables, run
`npm run db:migrate` against the production database, then `npm run build` and `npm start`.

Writing a long trip takes a minute or two, and the request stays open while it streams progress. The
planning route sets `maxDuration = 300` (seconds) for hosts like Vercel; make sure your host and any proxy in
front of it allow requests that long. If the browser disconnects, the trip is still saved and appears in
*My trips*.

## Project layout

```
db/schema.sql                  trips table (the plan is stored as JSONB)
scripts/migrate.mjs            applies the schema
src/lib/schema.ts              request and plan schemas (zod), shared types
src/lib/planner.ts             prompt, streaming call to OpenAI, progress parsing
src/lib/places.ts              Places API (New) client
src/lib/verify.ts              matching plan items to Google places; 30-day refresh
src/lib/trips.ts               database queries
src/app/api/trips/route.ts     POST: plan → check → save, streamed as NDJSON
src/app/trips/[id]/page.tsx    trip page
src/components/TripView.tsx    budget, itinerary, places, restaurants, map wiring
src/components/TripMap.tsx     Google map with numbered stops
src/middleware.ts              password gate
```

## Limitations

- Costs, opening hours and durations are the model's estimates. Google confirms that a place exists and
  whether it's closed, not its hours on your dates.
- Lines on the map join stops in visiting order; they are not walking or transit directions.
- Trips can be 1–14 days.
- One shared password; there are no separate user accounts.

## Scripts

| Command | |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm run typecheck` | TypeScript check |
| `npm run db:migrate` | Create or update the database schema |
