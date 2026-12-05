import { generatePlan, openaiConfigured, plannerModel, PlannerError } from "@/lib/planner";
import { placesConfigured, resolveDestination } from "@/lib/places";
import { TripRequest, type Destination, type StoredPlan } from "@/lib/schema";
import { createTrip } from "@/lib/trips";
import { verifyPlan } from "@/lib/verify";

export const dynamic = "force-dynamic";
export const maxDuration = 300; // seconds; a long trip can take a couple of minutes to write

// Streams newline-delimited JSON events while the trip is planned:
//   {"type":"stage","stage":"thinking"|"verifying"|"saving"}
//   {"type":"progress","stage":"places"|"restaurants"|"days"|"tips"|"writing","day":3,"latest":"…"}
//   {"type":"done","id":"<trip id>"}   or   {"type":"error","message":"…"}
// The trip is saved even if the browser disconnects part-way, so it still appears under My trips.
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = TripRequest.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid trip request." }, { status: 400 });
  }
  if (!openaiConfigured()) {
    return Response.json({ error: "OpenAI is not configured. Add OPENAI_API_KEY to .env and restart." }, { status: 400 });
  }
  const request = parsed.data;
  const sessionToken = typeof body?.sessionToken === "string" && /^[A-Za-z0-9_-]{1,36}$/.test(body.sessionToken)
    ? body.sessionToken : undefined;

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let open = true;
      const send = (event: object) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
        } catch {
          open = false; // browser went away; keep working so the trip still gets saved
        }
      };
      try {
        let destination: Destination | null = null;
        if (placesConfigured()) {
          destination = await resolveDestination(request.destination, request.destinationPlaceId, sessionToken)
            .catch(() => null); // planning still works without coordinates; places just go unchecked
        }
        send({ type: "stage", stage: "thinking" });
        const plan = await generatePlan(request, destination, (p) => send({ type: "progress", ...p }));

        send({
          type: "stage", stage: "verifying",
          skipped: !placesConfigured() ? "Skipped: no Google Maps key configured"
            : !destination ? "Skipped: couldn't find the destination on Google Maps" : null,
        });
        const checked = await verifyPlan(plan, destination);
        const stored: StoredPlan = { ...plan, ...checked, destination };

        send({ type: "stage", stage: "saving" });
        const id = await createTrip(request, stored, plannerModel());
        send({ type: "done", id });
      } catch (err) {
        const message = err instanceof PlannerError ? err.message
          : err instanceof Error ? `Something went wrong: ${err.message}` : "Something went wrong.";
        if (!(err instanceof PlannerError)) console.error("Trip generation failed:", err);
        send({ type: "error", message });
      } finally {
        if (open) controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
