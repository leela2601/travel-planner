"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function TripHeader({ id, title, meta, summary }: { id: string; title: string; meta: string[]; summary: string }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(title);
  const [draft, setDraft] = useState(title);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await fetch(`/api/trips/${id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: draft }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setError(data.error ?? "Could not rename."); return; }
    setName(data.title);
    setEditing(false);
    setError(null);
    router.refresh();
  }

  async function remove() {
    if (!confirm(`Delete "${name}"? This can't be undone.`)) return;
    setBusy(true);
    const res = await fetch(`/api/trips/${id}`, { method: "DELETE" });
    if (!res.ok) { setBusy(false); setError("Could not delete this trip."); return; }
    router.push("/trips");
    router.refresh();
  }

  return (
    <header className="trip-head">
      <div style={{ minWidth: 0, flex: 1 }}>
        {editing ? (
          <form className="title-edit" onSubmit={save}>
            <input className="input" value={draft} maxLength={140} autoFocus aria-label="Trip title"
                   onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setEditing(false)} />
            <button className="btn btn-primary" disabled={busy || !draft.trim()}>Save</button>
            <button type="button" className="btn btn-ghost" onClick={() => setEditing(false)}>Cancel</button>
          </form>
        ) : (
          <h1>{name}</h1>
        )}
        <div className="trip-meta">{meta.map((m) => <span key={m}>{m}</span>)}</div>
        <p className="trip-summary">{summary}</p>
        {error && <p className="status-error small" role="alert">⚠ {error}</p>}
      </div>
      <div className="trip-actions">
        {!editing && <button className="btn btn-sm" onClick={() => { setDraft(name); setEditing(true); }}>Rename</button>}
        <Link className="btn btn-sm" href={`/?from=${id}`}>Plan again</Link>
        <button className="btn btn-sm btn-danger" onClick={remove} disabled={busy}>Delete</button>
      </div>
    </header>
  );
}
