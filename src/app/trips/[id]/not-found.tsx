import Link from "next/link";
import { AppShell } from "@/components/AppShell";

export default function TripNotFound() {
  return (
    <AppShell>
      <div className="card empty">
        <h2>Trip not found</h2>
        <p>It may have been deleted, or the link is incomplete.</p>
        <Link className="btn btn-primary" href="/trips">See my trips</Link>
      </div>
    </AppShell>
  );
}
