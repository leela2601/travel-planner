import Link from "next/link";
import { AppShell } from "@/components/AppShell";

export default function NotFound() {
  return (
    <AppShell>
      <div className="card empty">
        <h2>Page not found</h2>
        <p>There&apos;s nothing at this address.</p>
        <Link className="btn btn-primary" href="/">Plan a trip</Link>
      </div>
    </AppShell>
  );
}
