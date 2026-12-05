import { autocompleteDestinations, placesConfigured } from "@/lib/places";

// Destination suggestions for the planner form. The Google key stays on the server.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const input = (url.searchParams.get("q") ?? "").trim();
  const session = url.searchParams.get("session") ?? "";
  if (!placesConfigured() || input.length < 2 || input.length > 100 || !/^[A-Za-z0-9_-]{1,36}$/.test(session)) {
    return Response.json({ suggestions: [] });
  }
  try {
    return Response.json({ suggestions: await autocompleteDestinations(input, session) });
  } catch {
    return Response.json({ suggestions: [] }); // suggestions are a convenience; typing a destination still works
  }
}
