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
  /** A client is signed in to the portal: the header offers their portal instead of Sign in. */
  signedIn?: boolean;
  /** Stylesheets the page needs on top of site.css. */
  css?: string | string[];
}

export const FONT_URL = "https://fonts.googleapis.com/css2?family=Hanken+Grotesk:ital,wght@0,400..800;1,400..800&display=swap";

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
    serviceType: ["Web design", "Search engine optimization", "Advertising", "Web app development", "Mobile app development", "Dashboards", "Automation", "AI tools"],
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
      <meta name="theme-color" content={meta.path === "/" ? "#0a1633" : "#fbfcfe"} />
      <link rel="icon" href="/img/favicon.svg" type="image/svg+xml" />
      <link rel="apple-touch-icon" href="/img/apple-touch-icon.png" />
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="" />
      <link rel="stylesheet" href={FONT_URL} />
      <link rel="stylesheet" href="/css/site.css" />
      {[meta.css ?? []].flat().map((href) => (
        <link rel="stylesheet" href={href} />
      ))}
      <script type="application/ld+json">{raw(JSON.stringify(jsonLd).replace(/</g, "\\u003c"))}</script>
    </head>
  );
}

export function Logo() {
  return (
    <a href="/" class="logo" aria-label="Built Once home">
      <span class="logo-mark" aria-hidden="true">
        B
      </span>
      Built Once
    </a>
  );
}

export function SiteLayout({ meta, htmlClass, children }: { meta: SiteMeta; htmlClass?: string; children: any }) {
  const s = meta.settings;
  const year = new Date().getUTCFullYear();
  const nav = [
    ["/work", "Work"],
    ["/services", "Services"],
    ["/process", "Process"],
    ["/insights", "Insights"],
  ];
  return (
    <>
      {raw("<!DOCTYPE html>")}
      <html lang="en" class={htmlClass}>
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
                <a href={meta.signedIn ? "/portal" : "/portal/login"} class="nav-signin">
                  {meta.signedIn ? "Your portal" : "Sign in"}
                </a>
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
                  <a href={meta.signedIn ? "/portal" : "/portal/login"}>{meta.signedIn ? "Your portal" : "Client sign in"}</a>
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
                <a href="/process">Process</a>
                <a href="/insights">Insights</a>
                <a href="/start">Start a project</a>
                <a href="/portal/login">Client portal</a>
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
            <div class="wrap">
              <div class="footer-base">
                <span>
                  © {year} {s.business_name} · {s.owner_name}
                  {s.location ? ` · ${s.location}` : ""}
                </span>
                <span>Websites, apps, automations &amp; AI</span>
              </div>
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
  // The app's own icon, enlarged and blurred, colours the tile behind the picture.
  const wash = item.icon ? <img class="media-wash" src={item.icon} alt="" aria-hidden="true" loading={loading} decoding="async" /> : null;
  if (s && s.frame === "phone") {
    return (
      <div class="media media-phone" style={style}>
        {wash}
        <img src={s.src} alt={s.alt} loading={loading} decoding="async" />
      </div>
    );
  }
  if (s) {
    return (
      <div class="media media-browser" style={style}>
        {wash}
        <div class="browser">
          <img src={s.src} alt={s.alt} loading={loading} decoding="async" />
        </div>
      </div>
    );
  }
  if (item.icon) {
    return (
      <div class="media media-icon" style={style}>
        {wash}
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
  hidden,
  sorts,
}: {
  item: PortfolioItem;
  headingLevel?: 2 | 3;
  shot?: Shot | null;
  num?: number;
  /** Left out by the filter on Work, but there for it to bring back. */
  hidden?: boolean;
  /** What it's sorted by on Work. */
  sorts?: string[];
}) {
  const H = headingLevel === 2 ? "h2" : "h3";
  return (
    <a class="work-card" href={`/work/${item.slug}`} data-for={sorts?.join(" ")} hidden={hidden}>
      <WorkMedia item={item} shot={shot} />
      <div class="work-body">
        <H class="work-title">{item.outcome}</H>
        <p class="work-now">{item.now}</p>
        <span class="work-meta">
          {num !== undefined && <span class="work-num">{String(num).padStart(2, "0")}</span>}
          {item.name} · {item.category}
        </span>
      </div>
    </a>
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
