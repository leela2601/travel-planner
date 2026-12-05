import Link from "next/link";
import { authEnabled } from "@/lib/auth";
import { Nav } from "./Nav";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <Link href="/" className="brand">
            <span className="brand-mark" aria-hidden>✈</span>
            <span className="brand-name">Trip Planner</span>
          </Link>
          <Nav />
          <div className="topbar-actions">
            <Link className="btn btn-primary btn-sm" href="/">+ New trip</Link>
            {authEnabled() && (
              <form action="/api/logout" method="post"><button className="btn btn-ghost btn-sm">Sign out</button></form>
            )}
          </div>
        </div>
      </header>
      <main className="container">{children}</main>
    </>
  );
}
