import { raw } from "hono/html";
import type { PortfolioItem, Shot } from "../content/portfolio";
import type { Settings } from "../lib/settings";
import { ProjectArt, artKindFor } from "./art";

export interface SiteMeta {
  title: string;
  description: string;
  path: string;
  siteUrl: string;
  settings: Settings;
  noindex?: boolean;
  type?: "website" | "article";
}

const FONT_URL =
  "https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..800&family=IBM+Plex+Mono:wght@400;500&display=swap";

export function Head({ meta }: { meta: SiteMeta }) {
  const url = meta.siteUrl.replace(/\/$/, "") + meta.path;
  const fullTitle = meta.path === "/" ? meta.title : `${meta.title} · ${meta.settings.business_name}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ProfessionalService",
    name: meta.settings.business_name,
    url: meta.siteUrl,
    founder: { "@type": "Person", name: meta.settings.owner_name },
    description: meta.settings.tagline,
    email: meta.settings.contact_email,
    areaServed: "US",
    serviceType: ["Web design", "Web app development", "Mobile app development", "Dashboards", "Automation", "AI tools"],
  };
  return (
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>{fullTitle}</title>
      <meta name="description" content={meta.description} />
      <link rel="canonical" href={url} />
      {meta.noindex && <meta name="robots" content="noindex" />}
      <meta property="og:type" content={meta.type ?? "website"} />
      <meta property="og:site_name" content={meta.settings.business_name} />
      <meta property="og:title" content={fullTitle} />
      <meta property="og:description" content={meta.description} />
      <meta property="og:url" content={url} />
      <meta property="og:image" content={meta.siteUrl.replace(/\/$/, "") + "/img/og.png"} />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="theme-color" content="#0b0b0b" />
      <link rel="icon" href="/img/favicon.svg" type="image/svg+xml" />
      <link rel="apple-touch-icon" href="/img/apple-touch-icon.png" />
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="" />
      <link rel="stylesheet" href={FONT_URL} />
      <link rel="stylesheet" href="/css/site.css" />
      <script type="application/ld+json">{raw(JSON.stringify(jsonLd).replace(/</g, "\\u003c"))}</script>
    </head>
  );
}

export function Logo() {
  return (
    <a href="/" class="logo" aria-label="Built Once home">
      Built Once<span class="logo-dot">.</span>
    </a>
  );
}

export function SiteLayout({ meta, children }: { meta: SiteMeta; children: any }) {
  const s = meta.settings;
  const year = new Date().getUTCFullYear();
  const nav = [
    ["/work", "Work"],
    ["/services", "Services"],
    ["/#process", "Process"],
    ["/insights", "Insights"],
  ];
  return (
    <>
      {raw("<!DOCTYPE html>")}
      <html lang="en">
        <Head meta={meta} />
        <body>
          <a class="skip" href="#main">
            Skip to content
          </a>
          <header class="site-header">
            <div class="wrap header-inner">
              <Logo />
              <nav class="site-nav" aria-label="Main">
                {nav.map(([href, label]) => (
                  <a href={href} aria-current={meta.path === href ? "page" : undefined}>
                    {label}
                  </a>
                ))}
                <a href="/start" class="btn btn-small">
                  Start a project
                </a>
              </nav>
              <details class="mobile-nav">
                <summary aria-label="Menu">
                  <span />
                  <span />
                </summary>
                <div class="mobile-nav-panel">
                  {nav.map(([href, label]) => (
                    <a href={href}>{label}</a>
                  ))}
                  <a href="/start" class="btn">
                    Start a project
                  </a>
                </div>
              </details>
            </div>
          </header>
          <main id="main">{children}</main>
          <footer class="site-footer">
            <div class="wrap footer-grid">
              <div>
                <Logo />
                <p class="muted footer-tag">{s.tagline}</p>
              </div>
              <div class="footer-links">
                <p class="footer-label">Site</p>
                <a href="/work">Work</a>
                <a href="/services">Services</a>
                <a href="/insights">Insights</a>
                <a href="/start">Start a project</a>
              </div>
              <div class="footer-links">
                <p class="footer-label">Contact</p>
                <a href={`mailto:${s.contact_email}`}>{s.contact_email}</a>
                {s.booking_url && <a href={s.booking_url}>Book a call</a>}
                {s.linkedin_url && <a href={s.linkedin_url}>LinkedIn</a>}
                {s.github_url && <a href={s.github_url}>GitHub</a>}
                {s.instagram_url && <a href={s.instagram_url}>Instagram</a>}
              </div>
            </div>
            <div class="wrap footer-base">
              <span>
                © {year} {s.business_name} · {s.owner_name}
                {s.location ? ` · ${s.location}` : ""}
              </span>
              <span>AI consulting, websites, apps, dashboards</span>
            </div>
          </footer>
        </body>
      </html>
    </>
  );
}

/** The picture for a project: a framed screenshot, the app icon on a tint, or drawn art. */
export function WorkMedia({ item, shot, eager = false }: { item: PortfolioItem; shot?: Shot | null; eager?: boolean }) {
  const s = shot === undefined ? item.shots?.[0] : shot;
  const style = `--h:${item.hue}`;
  const loading = eager ? "eager" : "lazy";
  if (s && s.frame === "phone") {
    return (
      <div class="media media-phone" style={style}>
        <img src={s.src} alt={s.alt} loading={loading} decoding="async" />
      </div>
    );
  }
  if (s) {
    return (
      <div class="media media-browser" style={style}>
        <div class="browser">
          <img src={s.src} alt={s.alt} loading={loading} decoding="async" />
        </div>
      </div>
    );
  }
  if (item.icon) {
    return (
      <div class="media media-icon" style={style}>
        <img src={item.icon} alt={`${item.name} app icon`} loading={loading} decoding="async" />
      </div>
    );
  }
  return (
    <div class="media media-art" style={style}>
      <ProjectArt kind={artKindFor(item.category)} hue={item.hue} label={`${item.name} illustration`} />
    </div>
  );
}

export function WorkCard({
  item,
  headingLevel = 3,
  shot,
  num,
}: {
  item: PortfolioItem;
  headingLevel?: 2 | 3;
  shot?: Shot | null;
  num?: number;
}) {
  const H = headingLevel === 2 ? "h2" : "h3";
  return (
    <a class="work-card" href={`/work/${item.slug}`}>
      <WorkMedia item={item} shot={shot} />
      <div class="work-body">
        <H class="work-title">
          {num !== undefined && <span class="work-num">{String(num).padStart(2, "0")}</span>}
          {item.name}
        </H>
        <span class="work-meta">
          {item.category} · {item.year}
        </span>
        <p>{item.tagline}</p>
      </div>
    </a>
  );
}

/** Every project as one row each: number, name, what it is, type, year. */
/** True when the project has AI features built in (it calls a language model). */
export function usesAI(p: PortfolioItem): boolean {
  return p.stack.some((t) => /claude api|openai|llm/i.test(t));
}

export function WorkIndex({ items }: { items: PortfolioItem[] }) {
  return (
    <div class="index">
      <div class="idx-head" aria-hidden="true">
        <span>No.</span>
        <span>Project</span>
        <span>What it is</span>
        <span class="idx-type">Type</span>
        <span class="idx-year">Year</span>
      </div>
      {items.map((p, i) => (
        <a class="idx-row" href={`/work/${p.slug}`} style={`--h:${p.hue}`}>
          <span class="idx-num">{String(i + 1).padStart(2, "0")}</span>
          <span class="idx-name">
            {p.icon ? <img src={p.icon} alt="" loading="lazy" /> : <span class="idx-swatch" />}
            {p.name}
            {usesAI(p) && <span class="idx-ai">AI</span>}
          </span>
          <span class="idx-desc">{p.tagline}</span>
          <span class="idx-type">{p.category}</span>
          <span class="idx-year">{p.year}</span>
        </a>
      ))}
    </div>
  );
}

export function SectionHead({ eyebrow, title, intro }: { eyebrow: string; title: any; intro?: string }) {
  return (
    <div class="section-head">
      <p class="eyebrow">{eyebrow}</p>
      <h2>{title}</h2>
      {intro && <p class="lead">{intro}</p>}
    </div>
  );
}
