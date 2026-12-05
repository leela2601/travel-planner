import { PHOTO_NAME, photoUrl, placesConfigured } from "@/lib/places";

// Serves Google place photos without exposing the API key: fetch a short-lived photo URL, then the image.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const name = url.searchParams.get("name") ?? "";
  const width = Math.min(1600, Math.max(100, Number(url.searchParams.get("w")) || 640));
  if (!placesConfigured() || !PHOTO_NAME.test(name)) return new Response("Not found", { status: 404 });
  try {
    const image = await fetch(await photoUrl(name, width), { signal: AbortSignal.timeout(15_000) });
    const type = image.headers.get("content-type") ?? "";
    if (!image.ok || !type.startsWith("image/")) return new Response("Photo unavailable", { status: 502 });
    return new Response(image.body, {
      headers: { "Content-Type": type, "Cache-Control": "private, max-age=86400" },
    });
  } catch {
    return new Response("Photo unavailable", { status: 502 });
  }
}
