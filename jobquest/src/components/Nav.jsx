"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

const TABS = [
  { href: "/app", label: "Saran" },
  { href: "/app/tracking", label: "Tracking" },
  { href: "/app/listings", label: "Semua Loker" },
  { href: "/app/profile", label: "Profil CV" },
  { href: "/app/settings", label: "Pengaturan" },
];

export default function Nav() {
  const pathname = usePathname();
  const router = useRouter();

  async function logout() {
    await fetch("/api/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <header className="top">
      <div className="inner">
        <Link href="/app" className="logo">Job<em>Quest</em></Link>
        <nav className="tabs">
          {TABS.map((t) => (
            <Link key={t.href} href={t.href} className={pathname === t.href ? "active" : ""}>
              {t.label}
            </Link>
          ))}
        </nav>
        <button className="btn sm" onClick={logout}>Keluar</button>
      </div>
    </header>
  );
}
