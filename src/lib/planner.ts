import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import type { ReasoningEffort } from "openai/resources/shared";
import { TripPlan, type Destination, type TripRequest } from "./schema";

export function openaiConfigured(): boolean {
  return Boolean(process.env.OPENAI_API_KEY);
}

export function plannerModel(): string {
  return process.env.OPENAI_MODEL || "gpt-6.1-sol";
}

const SYSTEM_PROMPT = `You are an experienced local travel planner. You build realistic, well-paced trips that fit the traveler's budget and interests.

Rules:
- Recommend only real places and restaurants that are open today and can be found on Google Maps. Use each one's official name, spelled as it appears on Google Maps. Prefer long-established spots over new openings.
- Give every cost in the trip currency, at realistic current local prices. The budget covers lodging, food, activities and local transport for the whole group; it excludes travel to and from the destination.
- The budget breakdown is for the whole group and the whole trip. Keep its sum within the budget. If the budget is unrealistic for the destination, plan the most affordable sensible version and say so in budget.notes.
- Plan exactly the requested number of days. Day 1 starts mid-morning, after arrival; the last day ends by mid-afternoon.
- Keep each day geographically tight. When moving between areas, add a transit item with the mode and rough travel time.
- Put meals at sensible local times, near that part of the route, at price levels that fit the budget.
- Pace: relaxed means 2-3 main sights a day with free time; balanced means 3-4; packed means 5 or more.
- When dates are given, respect opening days and seasons (for example, museums that close on Mondays).
- Every item of kind place or restaurant must reference an id from places or restaurants, and every place and restaurant must appear in the itinerary at least once.
- Times use 24-hour HH:MM and increase through each day.`;

function describeRequest(req: TripRequest, dest: Destination | null): string {
  const lines = [`Destination: ${dest?.address ? `${req.destination} (${dest.address})` : req.destination}`];
  if (req.startDate) {
    const start = new Date(`${req.startDate}T00:00:00Z`);
    const fmt = (d: Date) =>
      d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
    const end = new Date(start.getTime() + (req.days - 1) * 86_400_000);
    lines.push(`Dates: ${fmt(start)} to ${fmt(end)} (${req.days} day${req.days === 1 ? "" : "s"})`);
  } else {
    lines.push(`Trip length: ${req.days} day${req.days === 1 ? "" : "s"}, dates flexible`);
  }
  lines.push(`Travelers: ${req.travelers}`);
  lines.push(`Budget: ${req.budget.toLocaleString("en-US")} ${req.currency} in total for the group`);
  lines.push(`Interests: ${req.interests.length ? req.interests.join(", ") : "a good general mix"}`);
  lines.push(`Pace: ${req.pace}`);
  if (req.notes) lines.push(`Notes from the traveler: ${req.notes}`);
  return lines.join("\n");
}

export type PlanProgress = {
  stage: "writing" | "places" | "restaurants" | "days" | "tips";
  day: number;
  latest: string | null;
};

/** The last complete string value for `key` near the end of partial JSON. */
function lastValue(text: string, key: string): string | null {
  const tail = text.slice(-4000);
  const re = new RegExp(`"${key}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`, "g");
  let found: string | null = null;
  for (let m = re.exec(tail); m; m = re.exec(tail)) found = m[1];
  if (found === null) return null;
  try {
    return JSON.parse(`"${found}"`);
  } catch {
    return null;
  }
}

/** Where the model is in the plan, read from the partial JSON. Keys arrive in schema order. */
export function readProgress(text: string): PlanProgress {
  if (text.includes('"tips":')) return { stage: "tips", day: 0, latest: null };
  if (text.includes('"days":')) {
    const day = text.split('"day_number":').length - 1;
    return { stage: "days", day, latest: lastValue(text, "theme") };
  }
  if (text.includes('"restaurants":')) return { stage: "restaurants", day: 0, latest: lastValue(text, "name") };
  if (text.includes('"places":')) return { stage: "places", day: 0, latest: lastValue(text, "name") };
  return { stage: "writing", day: 0, latest: null };
}

export class PlannerError extends Error {}

function explain(err: unknown): string {
  if (err instanceof OpenAI.APIError) {
    if (err.status === 401) return "OpenAI rejected the API key. Check OPENAI_API_KEY.";
    if (err.status === 429) return "OpenAI rate limit or quota reached. Check your usage limits, then try again.";
    if (err.status === 404) return `The model "${plannerModel()}" isn't available to your account. Set OPENAI_MODEL to one that is.`;
    if (err.status === undefined) return "Could not reach OpenAI. Check your connection and try again.";
    return `OpenAI error (${err.status}): ${err.message}`;
  }
  return err instanceof Error ? err.message : String(err);
}

export async function generatePlan(
  req: TripRequest,
  dest: Destination | null,
  onProgress: (p: PlanProgress) => void,
): Promise<TripPlan> {
  const client = new OpenAI(); // reads OPENAI_API_KEY (and OPENAI_BASE_URL, if set)
  const effort = (process.env.OPENAI_REASONING_EFFORT ?? "low").trim() as ReasoningEffort;

  try {
    const stream = client.responses.stream({
      model: plannerModel(),
      instructions: SYSTEM_PROMPT,
      input: describeRequest(req, dest),
      text: { format: zodTextFormat(TripPlan, "trip_plan") },
      ...(effort ? { reasoning: { effort } } : {}),
      max_output_tokens: 32_000,
      store: false,
    });

    let text = "";
    let lastSent = "";
    let lastAt = 0;
    for await (const event of stream) {
      if (event.type !== "response.output_text.delta") continue;
      text += event.delta;
      const now = Date.now();
      if (now - lastAt < 250) continue; // reading progress from partial JSON is cheap, but not free
      lastAt = now;
      const progress = readProgress(text);
      const key = JSON.stringify(progress);
      if (key !== lastSent) {
        lastSent = key;
        onProgress(progress);
      }
    }

    const response = await stream.finalResponse();
    if (response.status === "incomplete") {
      const reason = response.incomplete_details?.reason;
      throw new PlannerError(
        reason === "max_output_tokens"
          ? "The plan ran too long to finish. Try fewer days."
          : `OpenAI stopped before the plan was finished (${reason ?? "unknown reason"}).`,
      );
    }
    if (!response.output_parsed) {
      const refusal = response.output
        .flatMap((o) => (o.type === "message" ? o.content : []))
        .find((c) => c.type === "refusal");
      throw new PlannerError(refusal ? `OpenAI declined: ${refusal.refusal}` : "OpenAI returned no plan. Try again.");
    }
    return tidy(response.output_parsed);
  } catch (err) {
    if (err instanceof PlannerError) throw err;
    throw new PlannerError(explain(err));
  }
}

/** Light clean-up the schema can't express: day order, and links to places that exist. */
function tidy(plan: TripPlan): TripPlan {
  const ids = new Set([...plan.places.map((p) => p.id), ...plan.restaurants.map((r) => r.id)]);
  const days = [...plan.days]
    .sort((a, b) => a.day_number - b.day_number)
    .map((d, i) => ({
      ...d,
      day_number: i + 1,
      items: d.items.map((it) => (it.ref_id && !ids.has(it.ref_id) ? { ...it, ref_id: null } : it)),
    }));
  if (!days.length) throw new PlannerError("OpenAI returned a plan with no days. Try again.");
  return { ...plan, days };
}
