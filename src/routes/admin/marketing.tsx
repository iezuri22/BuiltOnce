import { Hono } from "hono";
import type { Context } from "hono";
import { PORTFOLIO, portfolioBySlug } from "../../content/portfolio";
import { PLAYS, playByKey, suggestPlay, type Play } from "../../content/efficiency";
import type { AppEnv } from "../../env";
import { AIError, CONTENT_KINDS, aiConfigured, draftMarketingAI, type ContentKind, type MarketingDraft } from "../../lib/ai";
import { mailtoLink } from "../../lib/email";
import { factsToText, templateDraft, type MarketingFacts } from "../../lib/marketing";
import { PROJECT_TYPES, parseStoredRequirements } from "../../lib/requirements";
import { getPhases, getProject } from "../../lib/services";
import { PROSPECT_STATUSES, type Content, type Prospect, type ProspectStatus } from "../../lib/types";
import { addDays, formatDate, nowIso, randomId, renderMarkdown, slugify, todayIso } from "../../lib/util";
import { AdminLayout, Badge, CopyField, Empty, Tabs, back, Panel, type Tone } from "../../views/admin-layout";
import { Icon } from "../../views/portal-ui";

export const marketingRoutes = new Hono<AppEnv>();

const PUBLISHABLE = new Set(["case_study", "article"]);

/** The play to pitch a prospect: the one picked in the form, else the best match for what we know about them. */
function playForProspect(pr: Prospect, extra: string, chosen?: string): Play {
  return (chosen && playByKey(chosen)) || suggestPlay([pr.notes, pr.company, pr.website, extra].filter(Boolean).join(" "));
}

async function factsFor(
  c: Context<AppEnv>,
  source: string,
  extra: string,
  playKey?: string,
): Promise<{ facts: MarketingFacts; email?: string | null }> {
  const [kind, id] = source.split(":");
  const site = c.env.SITE_URL.replace(/\/$/, "");
  if (kind === "pl") {
    const play = playByKey(id);
    const proof = play && portfolioBySlug(play.proof);
    if (play) {
      return {
        facts: {
          name: play.area,
          tagline: play.after,
          audience: play.fits,
          problem: `Before: ${play.before}. Signs a business has this problem: ${play.signs.join("; ")}.`,
          solution: proof ? `${play.after}. A similar past project, ${proof.name}: ${proof.solution}` : play.after,
          link: proof ? `${site}/work/${proof.slug}` : site,
          angle: play.pitch,
        },
      };
    }
  }
  if (kind === "pf") {
    const item = portfolioBySlug(id);
    if (item) {
      return {
        facts: {
          name: item.name,
          tagline: item.tagline,
          audience: item.audience,
          problem: item.problem,
          solution: item.solution,
          features: item.features,
          stack: item.stack,
          link: `${c.env.SITE_URL.replace(/\/$/, "")}/work/${item.slug}`,
        },
      };
    }
  }
  if (kind === "pr") {
    const p = await getProject(c.env.DB, id);
    if (p) {
      const req = parseStoredRequirements(p.requirements_json);
      const phases = await getPhases(c.env.DB, p.id);
      return {
        email: p.client_email,
        facts: {
          name: p.name,
          tagline: p.summary ?? req?.summary ?? "",
          audience: [p.client_company, ...(req?.users ?? [])].filter(Boolean).join(", "),
          problem: req?.goals.join(". "),
          solution: phases.map((ph) => `${ph.name}: ${ph.description ?? ""}`).join(" "),
          features: req?.features.filter((f) => f.priority !== "could").map((f) => f.title),
          stack: [(PROJECT_TYPES as Record<string, string>)[p.type] ?? p.type],
          prospectName: p.client_name,
          prospectCompany: p.client_company ?? undefined,
          prospectNotes: extra || undefined,
        },
      };
    }
  }
  if (kind === "ps") {
    const pr = await c.env.DB.prepare("SELECT * FROM prospects WHERE id = ?").bind(id).first<Prospect>();
    if (pr) {
      const play = playForProspect(pr, extra, playKey);
      const showcase = portfolioBySlug(play.proof) ?? PORTFOLIO[0];
      return {
        email: pr.email,
        facts: {
          name: showcase?.name ?? "a recent project",
          tagline: showcase?.tagline,
          angle: play.pitch,
          link: showcase ? `${site}/work/${showcase.slug}` : undefined,
          prospectName: pr.name,
          prospectCompany: pr.company ?? undefined,
          prospectNotes: [pr.notes, pr.website && `Website: ${pr.website}`, extra].filter(Boolean).join(". ") || undefined,
        },
      };
    }
  }
  return { facts: { name: extra.split("\n")[0]?.slice(0, 80) || "Built Once", solution: extra } };
}

async function uniqueSlug(db: D1Database, title: string, exceptId?: string): Promise<string> {
  const base = slugify(title) || "post";
  let slug = base;
  for (let i = 2; i < 50; i++) {
    const hit = await db.prepare("SELECT id FROM content WHERE slug = ? AND id != ?").bind(slug, exceptId ?? "").first();
    if (!hit) return slug;
    slug = `${base}-${i}`;
  }
  return `${base}-${randomId(4)}`;
}

const PROSPECT_TONES: Record<keyof typeof PROSPECT_STATUSES, Tone> = { to_contact: "grey", contacted: "blue", replied: "violet", call_booked: "teal", won: "green", not_now: "grey" };

/* ---------------- Overview & studio ---------------- */

marketingRoutes.get("/", async (c) => {
  const tab = c.req.query("tab") || "studio";
  const db = c.env.DB;
  const ai = aiConfigured(c.env);
  let body: any;

  if (tab === "prospects") {
    const { results } = await db.prepare("SELECT * FROM prospects ORDER BY CASE status WHEN 'won' THEN 9 WHEN 'not_now' THEN 8 ELSE 0 END, COALESCE(next_follow_up, '9999'), created_at DESC").all<Prospect>();
    const rows = results ?? [];
    const today = todayIso();
    body = (
      <>
        {rows.length > 0 && (
          <div class="tally">
            {Object.entries(PROSPECT_STATUSES).map(([k, v]) => (
              <span class={`chip t-${PROSPECT_TONES[k as keyof typeof PROSPECT_STATUSES]}`}>
                {v} <b>{rows.filter((r) => r.status === k).length}</b>
              </span>
            ))}
          </div>
        )}
        {rows.length ? (
          <div class="sheet">
            <table class="table">
              <thead>
                <tr>
                  <th>Prospect</th>
                  <th>Last contact</th>
                  <th>Status and next follow-up</th>
                  <th>Outreach</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const open = !["won", "not_now"].includes(r.status);
                  return (
                    <tr id={`p-${r.id}`} class={open && r.next_follow_up && r.next_follow_up < today ? "row-late" : `t-${PROSPECT_TONES[r.status as keyof typeof PROSPECT_STATUSES] ?? "grey"}`}>
                      <td class="col-main">
                        <strong>{r.name}</strong>
                        <small>{[r.company, r.email, r.website, r.source].filter(Boolean).join(", ")}</small>
                        {r.notes && <span class="row-detail">{r.notes}</span>}
                      </td>
                      <td>{r.last_contacted ? formatDate(r.last_contacted) : <span class="muted">Not yet</span>}</td>
                      <td>
                        <form method="post" action={`/admin/marketing/prospects/${r.id}`} class="row-line">
                          <select name="status" aria-label="Status">
                            {Object.entries(PROSPECT_STATUSES).map(([k, v]) => (
                              <option value={k} selected={r.status === k}>
                                {v}
                              </option>
                            ))}
                          </select>
                          <input type="date" name="next_follow_up" value={r.next_follow_up ?? ""} aria-label="Next follow-up" />
                          <button class="act act-quiet" type="submit">
                            Save
                          </button>
                        </form>
                      </td>
                      <td>
                        <form method="post" action="/admin/marketing/draft" data-busy="Writing…" class="row-line">
                          <input type="hidden" name="source" value={`ps:${r.id}`} />
                          <input type="hidden" name="kind" value="outreach" />
                          <select name="play" aria-label="Idea to pitch" title="The time-saving idea the email leads with">
                            {PLAYS.map((p) => (
                              <option value={p.key} selected={p.key === playForProspect(r, "").key}>
                                Pitch: {p.area}
                              </option>
                            ))}
                          </select>
                          <button class="act act-go" name="mode" value={ai ? "ai" : "template"} type="submit">
                            Draft email
                          </button>
                        </form>
                        <form method="post" action={`/admin/marketing/prospects/${r.id}/contacted`} class="row-line">
                          <button class="act" type="submit" title="Sets last contact to today and a follow-up in 7 days">
                            Contacted today
                          </button>
                        </form>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>Add people and businesses you'd like to work with. Draft outreach, log contact, and get reminded to follow up.</Empty>
        )}
        <Panel id="add-prospect" title="Add a prospect">
          <form method="post" action="/admin/marketing/prospects" class="stack">
            <label>
              Name
              <input name="name" required />
            </label>
            <label>
              Company
              <input name="company" />
            </label>
            <label>
              Email
              <input name="email" type="email" />
            </label>
            <label>
              Website
              <input name="website" />
            </label>
            <div class="row">
              <label>
                Where you found them
                <input name="source" placeholder="Referral, LinkedIn, event…" />
              </label>
              <label>
                First follow-up
                <input type="date" name="next_follow_up" value={todayIso()} />
              </label>
            </div>
            <label>
              Notes <span class="opt">what they do, what might help them</span>
              <textarea name="notes" rows={4} />
            </label>
            <div>
              <button class="btn" type="submit">
                Add prospect
              </button>
            </div>
          </form>
        </Panel>
      </>
    );
  } else if (tab === "plays") {
    const usesAi = PLAYS.filter((p) => p.ai).length;
    body = (
      <div class="plays-admin">
        <p class="plays-intro">
          Problems you've already solved, ready to pitch. <span class="muted">{PLAYS.length} plays · {usesAi} use AI</span>
        </p>
        <ul class="play-list">
          {PLAYS.map((p) => {
            const proof = portfolioBySlug(p.proof);
            return (
              <li class="play-item" id={`play-${p.key}`}>
                <div class="play-row">
                  {proof?.icon ? (
                    <img class="play-icon" src={proof.icon} alt="" width={44} height={44} loading="lazy" />
                  ) : (
                    <span class="play-icon" aria-hidden="true" />
                  )}
                  <div class="play-main">
                    <h2>
                      {p.problem}
                      {p.ai && <span class="tag tag-ai">Uses AI</span>}
                    </h2>
                    <p class="play-fix">{p.after}</p>
                    <p class="play-replaces">
                      <span>Replaces</span> {p.before}
                    </p>
                  </div>
                  <form class="play-action" method="post" action="/admin/marketing/draft" data-busy="Writing…">
                    <input type="hidden" name="source" value={`pl:${p.key}`} />
                    <input type="hidden" name="kind" value="linkedin" />
                    <button class="btn btn-small btn-ghost" name="mode" value={ai ? "ai" : "template"} type="submit">
                      {ai ? "" : ""}Draft a post
                    </button>
                  </form>
                </div>
                <details class="play-more">
                  <summary>Signs, fit and pitch</summary>
                  <div class="play-detail">
                    <div>
                      <h3>Signs they need it</h3>
                      <ul>
                        {p.signs.map((x) => (
                          <li>{x}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <h3>Good fit for</h3>
                      <p>{p.fits}</p>
                      {proof && (
                        <>
                          <h3>Built in</h3>
                          <p>
                            <a href={`/work/${proof.slug}`} target="_blank" rel="noopener">
                              {proof.name} ↗
                            </a>
                          </p>
                        </>
                      )}
                    </div>
                    <div class="play-pitch">
                      <h3>Pitch</h3>
                      <blockquote>{p.pitch}</blockquote>
                      <button type="button" class="btn btn-small btn-ghost" data-copy={p.pitch}>
                        Copy pitch
                      </button>
                    </div>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      </div>
    );
  } else if (tab === "library") {
    const { results } = await db.prepare("SELECT * FROM content ORDER BY updated_at DESC LIMIT 200").all<Content>();
    const rows = results ?? [];
    body = (
      <section class="card">
        {rows.length ? (
          <table class="table">
            <thead>
              <tr>
                <th>Title</th>
                <th>Kind</th>
                <th>Status</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr>
                  <td>
                    <a href={`/admin/marketing/content/${r.id}`}>{r.title}</a>
                  </td>
                  <td class="small">{(CONTENT_KINDS as Record<string, string>)[r.kind] ?? r.kind}</td>
                  <td>
                    <Badge status={r.status} />
                  </td>
                  <td class="muted small">{formatDate(r.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty>Drafts you create in the studio are saved here.</Empty>
        )}
      </section>
    );
  } else {
    const [{ results: projects }, { results: published }, due] = await Promise.all([
      db
        .prepare("SELECT p.id, p.name, p.status, c.name AS client_name FROM projects p JOIN clients c ON c.id = p.client_id WHERE p.status IN ('active','complete','maintenance') ORDER BY p.updated_at DESC")
        .all<{ id: string; name: string; status: string; client_name: string }>(),
      db.prepare("SELECT source_ref FROM content WHERE kind = 'case_study' AND status = 'published'").all<{ source_ref: string }>(),
      db.prepare("SELECT COUNT(*) AS n FROM prospects WHERE next_follow_up <= ? AND status NOT IN ('won','not_now')").bind(todayIso()).first<{ n: number }>(),
    ]);
    const publishedRefs = new Set((published ?? []).map((r) => r.source_ref));
    const missingCase = PORTFOLIO.filter((p) => !publishedRefs.has(`pf:${p.slug}`));
    const happyClients = (projects ?? []).filter((p) => p.status !== "active");
    body = (
      <div class="grid-2 grid-wide-left">
        <form method="post" action="/admin/marketing/draft" class="card stack" data-busy="Writing your draft…">
          <h2>Write something</h2>
          <p class="muted">Turn your work into posts, case studies and emails. Edit before you publish.</p>
          <label>
            What's it about?
            <select name="source">
              <optgroup label="Portfolio">
                {PORTFOLIO.map((p) => (
                  <option value={`pf:${p.slug}`}>{p.name}</option>
                ))}
              </optgroup>
              {(projects?.length ?? 0) > 0 && (
                <optgroup label="Client projects">
                  {projects!.map((p) => (
                    <option value={`pr:${p.id}`}>
                      {p.name} ({p.client_name})
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Efficiency plays">
                {PLAYS.map((p) => (
                  <option value={`pl:${p.key}`}>{p.area}</option>
                ))}
              </optgroup>
              <option value="custom:">Something else (describe below)</option>
            </select>
          </label>
          <label>
            Format
            <select name="kind">
              {Object.entries(CONTENT_KINDS)
                .filter(([k]) => k !== "outreach")
                .map(([k, v]) => (
                  <option value={k}>{v}</option>
                ))}
            </select>
          </label>
          <label>
            Extra details <span class="opt">optional: angle, results, audience, anything to mention</span>
            <textarea name="extra" rows={4} />
          </label>
          <div class="inline-actions">
            {ai && (
              <button class="btn" name="mode" value="ai" type="submit">
                Draft with Claude
              </button>
            )}
            <button class={ai ? "btn btn-ghost" : "btn"} name="mode" value="template" type="submit">
              Draft from template
            </button>
          </div>
          {!ai && <p class="muted small">Add an ANTHROPIC_API_KEY for drafts written in your voice. Templates work without it.</p>}
        </form>
        <section class="card">
          <h2>This week's marketing</h2>
          <ul class="checklist">
            <li>
              <strong>Follow-ups due:</strong> {due?.n ?? 0}.{" "}
              <a href="/admin/marketing?tab=prospects">Open the pipeline</a>
            </li>
            {missingCase.length > 0 && (
              <li>
                <strong>Publish a case study.</strong> {missingCase.length} portfolio project{missingCase.length === 1 ? "" : "s"} don't have one on the site yet, starting with{" "}
                {missingCase[0].name}. Case studies are what people find on Google.
              </li>
            )}
            <li>
              <strong>Post once on LinkedIn</strong> about something you built or learned. Pick a project in the studio and choose “LinkedIn post”.
            </li>
            <li>
              <strong>Share one time-saving fix.</strong> Pick a play in the studio, or browse them with the signs to look for in{" "}
              <a href="/admin/marketing?tab=plays">Plays</a>.
            </li>
            {happyClients.length > 0 && (
              <li>
                <strong>Ask for a referral.</strong> {happyClients[0].client_name} ({happyClients[0].name}) is a good place to start. Choose that project and “Referral / review request”.
              </li>
            )}
            <li>
              <strong>Add 3 prospects</strong> you'd love to work with, and send one outreach email.
            </li>
          </ul>
        </section>
      </div>
    );
  }

  return c.html(
    <AdminLayout
      c={c}
      title="Marketing"
      actions={
        tab === "prospects" && (
          <button type="button" class="btn" popovertarget="add-prospect">
            <Icon name="plus" />
            Add a prospect
          </button>
        )
      }
    >
      <Tabs
        base="/admin/marketing"
        current={tab}
        tabs={[
          ["studio", "Studio"],
          ["plays", "Plays"],
          ["prospects", "Prospects"],
          ["library", "Library"],
        ]}
      />
      {body}
    </AdminLayout>,
  );
});

marketingRoutes.post("/draft", async (c) => {
  const form = await c.req.parseBody();
  const kind = String(form.kind ?? "") as ContentKind;
  if (!(kind in CONTENT_KINDS)) return back(c, "/admin/marketing", undefined, "Pick a format.");
  const source = String(form.source ?? "custom:");
  const extra = String(form.extra ?? "").trim().slice(0, 5000);
  const { facts } = await factsFor(c, source, extra, String(form.play ?? "") || undefined);
  const settings = c.get("settings");
  let draft: MarketingDraft;
  let note: string | undefined;
  let error: string | undefined;
  if (form.mode === "ai" && aiConfigured(c.env)) {
    try {
      draft = await draftMarketingAI(c.env, settings, { kind, facts: factsToText(facts) + (extra ? `\nExtra details: ${extra}` : "") });
      note = "Claude drafted this. Read it closely and make it yours before using it.";
    } catch (err) {
      draft = templateDraft(kind, facts, settings);
      error = `${err instanceof AIError ? err.message : "Claude was unavailable."} Used a template instead.`;
    }
  } else {
    draft = templateDraft(kind, facts, settings);
    note = "Template draft created. Edit it to fit.";
  }
  const id = randomId();
  await c.env.DB.prepare("INSERT INTO content (id, kind, title, body, source_ref, status) VALUES (?, ?, ?, ?, ?, 'draft')")
    .bind(id, kind, draft.title.slice(0, 200), draft.body, source)
    .run();
  if (source.startsWith("ps:")) {
    await c.env.DB.prepare("UPDATE prospects SET updated_at = ? WHERE id = ?").bind(nowIso(), source.slice(3)).run();
  }
  return back(c, `/admin/marketing/content/${id}`, note, error);
});

/* ---------------- Content editor ---------------- */

marketingRoutes.get("/content/:id", async (c) => {
  const item = await c.env.DB.prepare("SELECT * FROM content WHERE id = ?").bind(c.req.param("id")).first<Content>();
  if (!item) return c.notFound();
  const publishable = PUBLISHABLE.has(item.kind);
  const site = c.env.SITE_URL.replace(/\/$/, "");
  const recipient = item.source_ref ? (await factsFor(c, item.source_ref, "")).email : null;
  const isEmail = ["email", "referral", "outreach"].includes(item.kind);
  return c.html(
    <AdminLayout c={c} title={item.title}>
      <p class="muted">
        {(CONTENT_KINDS as Record<string, string>)[item.kind]} · <Badge status={item.status} /> · updated {formatDate(item.updated_at)}
      </p>
      <div class="grid-2">
        <form method="post" action={`/admin/marketing/content/${item.id}`} class="card stack">
          <label>
            {isEmail ? "Subject" : "Title"}
            <input name="title" value={item.title} required />
          </label>
          <label>
            Body {publishable && <span class="hint">Markdown: ## headings, - bullets, **bold**, [links](/start)</span>}
            <textarea name="body" rows={22} class="mono">
              {item.body}
            </textarea>
          </label>
          <div class="inline-actions">
            <button class="btn" name="action" value="save" type="submit">
              Save
            </button>
            {publishable && item.status === "draft" && (
              <button class="btn btn-ghost" name="action" value="publish" type="submit">
                Save & publish to site
              </button>
            )}
            {publishable && item.status === "published" && (
              <button class="btn btn-ghost" name="action" value="unpublish" type="submit">
                Unpublish
              </button>
            )}
            <button type="button" class="btn btn-ghost" data-copy-target="textarea[name=body]">
              Copy text
            </button>
            {isEmail && (
              <a class="btn btn-ghost" href={mailtoLink(recipient, item.title, item.body)}>
                Open in email
              </a>
            )}
          </div>
        </form>
        <section class="card">
          <h2>Preview</h2>
          {item.status === "published" && item.slug && (
            <>
              <p class="small">Live at:</p>
              <CopyField value={`${site}/insights/${item.slug}`} />
            </>
          )}
          {publishable ? (
            <article class="prose-preview" dangerouslySetInnerHTML={{ __html: `<h1>${item.title.replace(/</g, "&lt;")}</h1>` + renderMarkdown(item.body) }} />
          ) : (
            <pre class="note-body">{item.body}</pre>
          )}
          <form method="post" action={`/admin/marketing/content/${item.id}/delete`} data-confirm="Delete this draft?">
            <button class="linklike danger small" type="submit">
              Delete
            </button>
          </form>
        </section>
      </div>
    </AdminLayout>,
  );
});

marketingRoutes.post("/content/:id", async (c) => {
  const item = await c.env.DB.prepare("SELECT * FROM content WHERE id = ?").bind(c.req.param("id")).first<Content>();
  if (!item) return c.notFound();
  const form = await c.req.parseBody();
  const title = String(form.title ?? item.title).trim().slice(0, 200) || item.title;
  const body = String(form.body ?? item.body).slice(0, 100000);
  const action = String(form.action ?? "save");
  let status = item.status;
  let slug = item.slug;
  let publishedAt = item.published_at;
  if (action === "publish" && PUBLISHABLE.has(item.kind)) {
    status = "published";
    slug = item.slug ?? (await uniqueSlug(c.env.DB, title, item.id));
    publishedAt = publishedAt ?? nowIso();
  } else if (action === "unpublish") {
    status = "draft";
  }
  await c.env.DB.prepare("UPDATE content SET title = ?, body = ?, status = ?, slug = ?, published_at = ?, updated_at = ? WHERE id = ?")
    .bind(title, body, status, slug, publishedAt, nowIso(), item.id)
    .run();
  const msg = action === "publish" ? "Published. It's live under Insights." : action === "unpublish" ? "Unpublished." : "Saved.";
  return back(c, `/admin/marketing/content/${item.id}`, msg);
});

marketingRoutes.post("/content/:id/delete", async (c) => {
  await c.env.DB.prepare("DELETE FROM content WHERE id = ?").bind(c.req.param("id")).run();
  return back(c, "/admin/marketing?tab=library", "Deleted.");
});

/* ---------------- Prospects ---------------- */

marketingRoutes.post("/prospects", async (c) => {
  const form = await c.req.parseBody();
  const v = (k: string, max = 500) => String(form[k] ?? "").trim().slice(0, max) || null;
  const name = v("name", 200);
  if (!name) return back(c, "/admin/marketing?tab=prospects", undefined, "Add a name.");
  const follow = /^\d{4}-\d{2}-\d{2}$/.test(String(form.next_follow_up ?? "")) ? String(form.next_follow_up) : null;
  await c.env.DB.prepare("INSERT INTO prospects (id, name, company, email, website, source, notes, next_follow_up) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(randomId(), name, v("company", 200), v("email", 200), v("website", 300), v("source", 200), v("notes", 3000), follow)
    .run();
  return back(c, "/admin/marketing?tab=prospects", `${name} added.`);
});

marketingRoutes.post("/prospects/:id", async (c) => {
  const form = await c.req.parseBody();
  const status = String(form.status ?? "") as ProspectStatus;
  const follow = /^\d{4}-\d{2}-\d{2}$/.test(String(form.next_follow_up ?? "")) ? String(form.next_follow_up) : null;
  if (!(status in PROSPECT_STATUSES)) return back(c, "/admin/marketing?tab=prospects", undefined, "Unknown status.");
  await c.env.DB.prepare("UPDATE prospects SET status = ?, next_follow_up = ?, updated_at = ? WHERE id = ?").bind(status, follow, nowIso(), c.req.param("id")).run();
  return back(c, `/admin/marketing?tab=prospects#p-${c.req.param("id")}`, "Updated.");
});

marketingRoutes.post("/prospects/:id/contacted", async (c) => {
  const today = todayIso();
  await c.env.DB.prepare(
    "UPDATE prospects SET last_contacted = ?, next_follow_up = ?, status = CASE WHEN status = 'to_contact' THEN 'contacted' ELSE status END, updated_at = ? WHERE id = ?",
  )
    .bind(today, addDays(today, 7), nowIso(), c.req.param("id"))
    .run();
  return back(c, `/admin/marketing?tab=prospects#p-${c.req.param("id")}`, "Logged. Follow-up set for one week from today.");
});
