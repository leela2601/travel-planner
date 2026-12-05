"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function Nav() {
  const path = usePathname();
  const links = [
    { href: "/", label: "Plan a trip", active: path === "/" },
    { href: "/trips", label: "My trips", active: path.startsWith("/trips") },
  ];
  return (
    <nav className="nav">
      {links.map((l) => (
        <Link key={l.href} href={l.href} aria-current={l.active ? "page" : undefined}>{l.label}</Link>
      ))}
    </nav>
  );
}
