import { deleteTrip, renameTrip } from "@/lib/trips";

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => null)) as { title?: unknown } | null;
  const title = typeof body?.title === "string" ? body.title.trim() : "";
  if (!title || title.length > 140) {
    return Response.json({ error: "Title must be 1–140 characters." }, { status: 400 });
  }
  if (!(await renameTrip(id, title))) return Response.json({ error: "Trip not found." }, { status: 404 });
  return Response.json({ ok: true, title });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!(await deleteTrip(id))) return Response.json({ error: "Trip not found." }, { status: 404 });
  return Response.json({ ok: true });
}
