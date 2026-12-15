import Link from "next/link";
import { Logo } from "@/components/Logo";
import { site } from "@/lib/site";

const nav = [
  { href: "/services", label: "Services" },
  { href: "/work", label: "Work" },
  { href: "/maintenance", label: "Maintenance" },
  { href: "/about", label: "About" },
];

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line/70 bg-paper/85 backdrop-blur">
        <div className="container-x flex h-16 items-center justify-between">
          <Logo />
          <nav className="hidden items-center gap-7 text-sm text-ink-2 md:flex">
            {nav.map((n) => (
              <Link key={n.href} href={n.href} className="hover:text-ink">
                {n.label}
              </Link>
            ))}
          </nav>
          <Link href="/start" className="btn-primary btn-sm sm:btn">
            Start a project
          </Link>
        </div>
        <nav className="container-x flex gap-5 overflow-x-auto pb-3 text-sm text-ink-2 md:hidden">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className="shrink-0 hover:text-ink">
              {n.label}
            </Link>
          ))}
        </nav>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="mt-24 border-t border-line bg-white">
        <div className="container-x grid gap-10 py-12 sm:grid-cols-[1.5fr_1fr_1fr]">
          <div>
            <Logo />
            <p className="mt-3 max-w-sm text-sm text-ink-3">
              {site.tagline} Apps, platforms, integrations and the monthly care that keeps them running. Based in {site.location}, working with clients anywhere.
            </p>
          </div>
          <div className="text-sm">
            <p className="label">Explore</p>
            <ul className="space-y-2 text-ink-2">
              {nav.map((n) => (
                <li key={n.href}>
                  <Link href={n.href} className="hover:text-ink">{n.label}</Link>
                </li>
              ))}
              <li><Link href="/start" className="hover:text-ink">Start a project</Link></li>
            </ul>
          </div>
          <div className="text-sm">
            <p className="label">Contact</p>
            <ul className="space-y-2 text-ink-2">
              <li><a href={`mailto:${site.email}`} className="hover:text-ink">{site.email}</a></li>
              <li><a href={site.linkedin} className="hover:text-ink">LinkedIn</a></li>
              <li><a href={site.github} className="hover:text-ink">GitHub</a></li>
              <li><a href={site.appStore} className="hover:text-ink">App Store</a></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-line py-5 text-center text-xs text-ink-3">
          © {new Date().getFullYear()} {site.name} · {site.owner}
        </div>
      </footer>
    </>
  );
}
