import { Hono } from "hono";
import type { Context } from "hono";
import type { AppEnv } from "../../env";
import { listClientUsers } from "../../lib/accounts";
import { AIError, aiConfigured, readMeetingAI } from "../../lib/ai";
import { emailConfigured } from "../../lib/email";
import { type Change, KIND_NAMES, MOVES, type Standing, words as bare, changeBrief } from "../../lib/compare";
import { type Found, type FoundFeature, type FoundStep, OWNERS, type Picked, addToRequirements, foundNothing, isOwner, parseFound, readMeetingQuick } from "../../lib/meetings";
import { scheduleTimeline } from "../../lib/planning";
import { BUILD_STATUSES, isBuildStatus, listTasks, listTeamTasks, saveTask, saveTeamTask, setBuildStatus, setTaskDone, setTeamTaskDone } from "../../lib/progress";
import { PRIORITIES, type Priority, parseStoredRequirements } from "../../lib/requirements";
import { getPhases, getProject, logActivity, setPhaseStatus, touchProject } from "../../lib/services";
import { projectState } from "../../lib/standing";
import { MAX_TRANSCRIPT, type Transcript, findQuote, isDay, keepText, readTranscript } from "../../lib/transcript";
import type { Note, ProjectWithClient } from "../../lib/types";
import { lines, nowIso, randomId, shortDate, todayIso } from "../../lib/util";
import { type Upload, readUploads, saveFiles, saveRequirements, shareRequirements } from "../../lib/workspace";
import { AdminLayout, Badge, Empty, back } from "../../views/admin-layout";
import { AttachField, Clip } from "../../views/files";
import { type Audience, NotifyField, emailClient, told } from "./workspace";

/**
 * Meetings: paste the transcript, see how it compares with where the project stands and what was said before, check
 * what it changes and what's new, then add it. Nothing reaches the project or the client until it's been checked. Mounted on /admin/projects.
 */
export const meetingRoutes = new Hono<AppEnv>();
/** Pasting one from the dashboard, before picking the project. Mounted on /admin/meetings. */
export const newMeetingRoutes = new Hono<AppEnv>();

type Form = Record<string, string | File | (string | File)[]>;
const text = (form: Form, key: string, max: number) => (typeof form[key] === "string" ? (form[key] as string).trim().slice(0, max) : "");
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const names = (of: string[]) => new Intl.ListFormat("en-US").format(of);

const KINDS = { meeting: "Meeting", call: "Call", email: "Email", note: "Note" } as const;

export const meetingUrl = (projectId: string, noteId: string) => `/admin/projects/${projectId}/meetings/${noteId}`;
const requirementsUrl = (projectId: string) => `/admin/projects/${projectId}?tab=requirements`;

/* ---------------- Pasting one in ---------------- */

/** `projects` is set when it could be for any of them. */
export function MeetingForm({ action, ai, projects }: { action: string; ai: boolean; projects?: { id: string; name: string; client_name: string }[] }) {
  return (
    <form method="post" action={action} enctype="multipart/form-data" class="card stack" id="add-meeting" data-busy="Reading it. This can take a minute…">
      {!projects && <h2>Add a meeting</h2>}
      {projects && (
        <label>
          Project
          <select name="project" required>
            {projects.length !== 1 && <option value="">Choose one</option>}
            {projects.map((p) => (
              <option value={p.id}>
                {p.name} · {p.client_name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Transcript or notes
        <textarea name="body" rows={12} required data-transcript placeholder="Paste it from Zoom, Teams, Google Meet or anywhere else. Your own notes work too." />
      </label>
      {/* Shown by admin.js, which reads the file into the box above. */}
      <label class="attach-pick" data-open-transcript hidden>
        <input type="file" accept=".txt,.vtt,.srt,.md,.docx" />
        <Clip />
        <span>Open a transcript file</span>
      </label>
      <label>
        Title <span class="opt">optional</span>
        <input name="title" maxlength={200} placeholder="Discovery call" />
      </label>
      <div class="row">
        <label>
          Date
          <input type="date" name="met_on" value={todayIso()} data-today />
        </label>
        <label>
          Kind
          <select name="kind">
            {Object.entries(KINDS).map(([k, label]) => (
              <option value={k}>{label}</option>
            ))}
          </select>
        </label>
      </div>
      <details class="item-edit">
        <summary>Attach files or share it with the client</summary>
        <div class="stack">
          <AttachField />
          <label class="check">
            <input type="checkbox" name="share" value="1" /> Let the client read all of this
          </label>
        </div>
      </details>
      {!ai && <KeywordNote />}
      <div class="inline-actions">
        <button class="btn" type="submit" name="read" value="1">
          Find requirements and next steps
        </button>
        <button class="btn btn-ghost" type="submit" name="read" value="">
          Just save it
        </button>
      </div>
    </form>
  );
}

const KeywordNote = () => (
  <p class="hint">
    Claude isn't connected, so this goes by keywords and will miss things. <a href="/admin/settings">Connect it in Settings</a>.
  </p>
);

export type NewMeeting = { body: string; title: string; kind: string; met: string; share: boolean; uploads: Upload[] };

/** Saves it as a note, without its timestamps. Its id. */
export async function saveMeeting(db: D1Database, p: Pick<ProjectWithClient, "id" | "status">, m: NewMeeting): Promise<string> {
  const id = randomId();
  await db
    .prepare("INSERT INTO notes (id, project_id, kind, title, body, met_on, shared_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(id, p.id, m.kind, m.title || null, keepText(m.body), m.met, m.share ? nowIso() : null)
    .run();
  await saveFiles(db, p.id, { note: id }, m.uploads);
  if (p.status === "inquiry") await db.prepare("UPDATE projects SET status = 'discovery' WHERE id = ?").bind(p.id).run();
  await touchProject(db, p.id);
  await logActivity(db, p.id, "note", `${KINDS[m.kind as keyof typeof KINDS] ?? "Note"} added${m.title ? `: ${m.title.slice(0, 100)}` : ""}`);
  return id;
}

/** Reads a note against the project as it stands today, and keeps what it finds to be checked. */
export async function readMeeting(c: Context<AppEnv>, p: ProjectWithClient, note: Pick<Note, "id" | "title" | "body" | "met_on" | "created_at">) {
  const db = c.env.DB;
  const s = c.get("settings");
  const [users, state] = await Promise.all([listClientUsers(db, p.client_id), projectState(db, p, note)]);
  const ctx = {
    transcript: readTranscript(note.body),
    met: note.met_on ?? note.created_at.slice(0, 10),
    ours: [s.owner_name, s.business_name],
    now: parseStoredRequirements(p.requirements_json),
    state,
  };
  let found: Found;
  try {
    found = aiConfigured(c.env)
      ? await readMeetingAI(c.env, s, { ...ctx, project: p.name, client: p.client_company || p.client_name, people: [...new Set([p.client_name, ...users.map((u) => u.name)])], title: note.title ?? "" })
      : readMeetingQuick(ctx);
  } catch (err) {
    if (!(err instanceof AIError)) throw err;
    found = { ...readMeetingQuick(ctx), problem: err.message.replace(/[\s.]*$/, ".") };
  }
  await db.prepare("UPDATE notes SET found_json = ?, applied_at = NULL WHERE id = ? AND project_id = ?").bind(JSON.stringify(found), note.id, p.id).run();
}

/** Everything the form posts. */
async function addMeeting(c: Context<AppEnv>, p: ProjectWithClient, parsed: Form, failUrl: string) {
  const body = text(parsed, "body", Infinity);
  if (!body) return back(c, failUrl, undefined, "There was nothing to read. Paste the transcript or your notes.");
  if (body.length > MAX_TRANSCRIPT) return back(c, failUrl, undefined, `That's over ${MAX_TRANSCRIPT.toLocaleString("en-US")} characters. Paste it in two parts.`);
  const uploads = await readUploads(parsed.files, { documents: true });
  if (!Array.isArray(uploads)) return back(c, failUrl, undefined, uploads.text);
  const kind = text(parsed, "kind", 20);
  const id = await saveMeeting(c.env.DB, p, {
    body,
    title: text(parsed, "title", 200),
    kind: Object.hasOwn(KINDS, kind) ? kind : "meeting",
    met: isDay(parsed.met_on) ? parsed.met_on : todayIso(),
    share: parsed.share === "1",
    uploads,
  });
  if (parsed.read !== "1") return back(c, `${requirementsUrl(p.id)}#note-${id}`, "Saved.");
  await readMeeting(c, p, (await getNote(c.env.DB, p.id, id))!);
  return c.redirect(meetingUrl(p.id, id), 303);
}

const getNote = (db: D1Database, projectId: string, id: string) => db.prepare("SELECT * FROM notes WHERE id = ? AND project_id = ?").bind(id, projectId).first<Note>();

meetingRoutes.post("/:id/notes", async (c) => {
  const p = await getProject(c.env.DB, c.req.param("id"));
  if (!p) return c.notFound();
  return addMeeting(c, p, await c.req.parseBody({ all: true }), requirementsUrl(p.id));
});

newMeetingRoutes.get("/new", async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT p.id, p.name, COALESCE(NULLIF(c.company, ''), c.name) AS client_name FROM projects p JOIN clients c ON c.id = p.client_id WHERE p.status != 'lost' ORDER BY p.updated_at DESC LIMIT 200",
  ).all<{ id: string; name: string; client_name: string }>();
  return c.html(
    <AdminLayout
      c={c}
      title="Add a meeting"
      actions={
        <a class="btn btn-ghost" href="/admin/projects/new">
          New client or project
        </a>
      }
    >
      {results?.length ? (
        <div class="form-narrow">
          <MeetingForm action="/admin/meetings/new" ai={aiConfigured(c.env)} projects={results} />
        </div>
      ) : (
        <Empty>
          A meeting belongs to a project. <a href="/admin/projects/new">Start one</a> and paste the transcript there.
        </Empty>
      )}
    </AdminLayout>,
  );
});

newMeetingRoutes.post("/new", async (c) => {
  const parsed = await c.req.parseBody({ all: true });
  const p = await getProject(c.env.DB, text(parsed, "project", 40));
  if (!p) return back(c, "/admin/meetings/new", undefined, "Choose the project it was about.");
  return addMeeting(c, p, parsed, "/admin/meetings/new");
});

/* ---------------- Checking what was found ---------------- */

/** The words it came from, linked to where they were said. When they're already on show, only who said them. */
function Quote({ words, transcript, shown = "" }: { words: string; transcript: Transcript; shown?: string }) {
  const at = words ? findQuote(transcript.turns, words) : -1;
  if (at < 0) return null;
  const who = transcript.turns[at]!.speaker;
  if (shown && bare(words).endsWith(bare(shown)))
    return (
      <a class="found-quote" href={`#t${at}`}>
        {who ? `${who} said this` : "In the notes"}
      </a>
    );
  return (
    <a class="found-quote" href={`#t${at}`}>
      <q>{words}</q> {who}
    </a>
  );
}

/** It also came up in an earlier meeting. */
const Before = ({ p, at }: { p: ProjectWithClient; at: FoundStep["before"] }) =>
  at && (
    <a class="small found-before" href={meetingUrl(p.id, at.note)}>
      {at.left ? "Left out on" : "Also came up"} {shortDate(at.on)}
    </a>
  );

const moveName = (x: Pick<Change, "kind" | "to">) => (MOVES[x.kind] as Record<string, string>)[x.to] ?? "";

/** Something already on the project that the meeting finishes, moves, answers or changes. */
function ChangeRow({ x, i, transcript, bills }: { x: Change; i: number; transcript: Transcript; bills: boolean }) {
  const moves = Object.entries(MOVES[x.kind]);
  const wording = { question: "The answer", limit: "New wording" }[x.kind as string];
  return (
    <li class="found found-change">
      <input type="checkbox" name={`c${i}`} value="1" checked={x.sure} aria-label={`Update ${x.title}`} />
      <div class="found-main">
        <div class="found-line">
          <p class="found-item">
            <strong>{x.title}</strong>
            <span class="muted small">{[KIND_NAMES[x.kind], x.was].filter(Boolean).join(", ")}</span>
          </p>
          {moves.length > 1 ? (
            <select name={`c${i}_to`} aria-label="What happened">
              {moves.map(([k, name]) => (
                <option value={k} selected={k === x.to}>
                  {name}
                </option>
              ))}
            </select>
          ) : (
            <span class="found-to">{moveName(x)}</span>
          )}
          {"moved" in MOVES[x.kind] && <input type="date" name={`c${i}_due`} value={x.due_on ?? ""} aria-label="New date" />}
        </div>
        {wording ? (
          <textarea name={`c${i}_note`} rows={x.note.length > 90 ? 2 : 1} maxlength={500} aria-label={wording} placeholder={wording}>
            {x.note}
          </textarea>
        ) : (
          x.note && <p class="small">{x.note}</p>
        )}
        {bills && <p class="hint">Marking it started opens its invoice.</p>}
        {x.to === "dropped" && <p class="hint">Takes the requirement and its write-up out of the brief.</p>}
        <Quote words={x.quote} transcript={transcript} shown={x.note} />
      </div>
    </li>
  );
}

const SHOWN = 5;

function Listed({ items, empty }: { items: any[]; empty: string }) {
  if (!items.length) return <p class="muted">{empty}</p>;
  return (
    <>
      <ul>
        {items.slice(0, SHOWN).map((i) => (
          <li>{i}</li>
        ))}
      </ul>
      {items.length > SHOWN && (
        <details class="item-edit">
          <summary>{items.length - SHOWN} more</summary>
          <ul>
            {items.slice(SHOWN).map((i) => (
              <li>{i}</li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

/** Where things were when the meeting was read. */
function StandingCard({ s, comparison, past }: { s: Standing; comparison: string; past: boolean }) {
  const plan = s.schedule;
  const late = (on: string | null) => Boolean(on && on < s.on);
  return (
    <section class="card stand">
      <div class="card-head">
        <h2>{past ? "Where the project stood" : "Where the project stands"}</h2>
        <span class="muted small">{shortDate(s.on)}</span>
      </div>
      {comparison && <p class="stand-lead">{comparison}</p>}
      <div class="stand-cols">
        <div>
          <h3>{s.since ? `Done since ${shortDate(s.since.on)}` : "Done so far"}</h3>
          <Listed items={s.done} empty="Nothing yet." />
        </div>
        <div>
          <h3>Schedule</h3>
          {plan ? (
            <>
              <ul>
                {plan.phases.map((x, i) => (
                  <li class={i === plan.at ? "is-now" : ""}>
                    {x.name}
                    <span class={i === plan.at && plan.late ? "small is-late" : "muted small"}>
                      {x.status === "done" ? "Done" : i === plan.at && plan.late ? `${many(plan.late, "day")} late` : `${x.status === "in_progress" ? "Due" : "By"} ${shortDate(x.end)}`}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p class="muted">No phases with dates yet.</p>
          )}
        </div>
        <div>
          <h3>Risks</h3>
          <Listed items={s.risks} empty="None noted." />
        </div>
        <div>
          <h3>Still open</h3>
          <Listed
            items={[
              ...s.open.map((t) => (
                <>
                  {t.title}
                  <span class={late(t.due_on) ? "small is-late" : "muted small"}>
                    {OWNERS[t.who]}
                    {t.due_on && (late(t.due_on) ? `, was due ${shortDate(t.due_on)}` : `, by ${shortDate(t.due_on)}`)}
                  </span>
                </>
              )),
              ...(s.questions ? [many(s.questions, "open question")] : []),
            ]}
            empty="Nothing."
          />
        </div>
      </div>
    </section>
  );
}

function FeatureRow({ p, f, i, transcript, titles }: { p: ProjectWithClient; f: FoundFeature; i: number; transcript: Transcript; titles: Map<string, string> }) {
  const adds = titles.get(f.match);
  return (
    <li class="found">
      <input type="checkbox" name={`f${i}`} value="1" checked={!f.before?.left} aria-label={`Add ${f.title}`} />
      <div class="found-main">
        <div class="found-line">
          {adds ? (
            <p class="found-adds">
              Adds to{" "}
              <a href={`/admin/projects/${p.id}/requirement/${f.match}`} target="_blank" rel="noopener">
                {adds}
              </a>
            </p>
          ) : (
            <input name={`f${i}_title`} value={f.title} maxlength={80} aria-label="Requirement" />
          )}
          <select name={`f${i}_priority`} aria-label="Priority">
            {PRIORITIES.map((x) => (
              <option value={x} selected={x === f.priority}>
                {{ must: "Must have", should: "Should have", could: "Nice to have" }[x]}
              </option>
            ))}
          </select>
        </div>
        <textarea name={`f${i}_detail`} rows={f.detail.length > 90 ? 2 : 1} maxlength={400} aria-label={adds ? "What's new" : "In one sentence"} placeholder="In one sentence">
          {f.detail}
        </textarea>
        {(f.description || f.done.length > 0) && (
          <details class="item-edit">
            <summary>Write-up</summary>
            <div class="stack">
              <textarea name={`f${i}_description`} rows={Math.min(12, f.description.split("\n").length + 2)} maxlength={8000} aria-label="Write-up">
                {f.description}
              </textarea>
              {f.done.length > 0 && (
                <label>
                  Finished when <span class="opt">one per line</span>
                  <textarea name={`f${i}_done`} rows={f.done.length + 1}>
                    {f.done.join("\n")}
                  </textarea>
                </label>
              )}
            </div>
          </details>
        )}
        <Before p={p} at={f.before} />
        <Quote words={f.quote} transcript={transcript} shown={f.detail} />
      </div>
    </li>
  );
}

function StepRow({ p, s, i, transcript }: { p: ProjectWithClient; s: FoundStep; i: number; transcript: Transcript }) {
  return (
    <li class="found">
      <input type="checkbox" name={`s${i}`} value="1" checked={!s.before?.left} aria-label={`Add ${s.title}`} />
      <div class="found-main">
        <div class="found-line">
          <input name={`s${i}_title`} value={s.title} maxlength={150} aria-label="Next step" />
          <select name={`s${i}_owner`} aria-label="Whose it is">
            {Object.entries(OWNERS).map(([k, label]) => (
              <option value={k} selected={k === s.owner}>
                {label}
              </option>
            ))}
          </select>
          <input type="date" name={`s${i}_due`} value={s.due_on ?? ""} aria-label="By when" />
        </div>
        <input name={`s${i}_detail`} value={s.detail} maxlength={2000} aria-label="Details" placeholder="Details, optional" />
        <Before p={p} at={s.before} />
        <Quote words={s.quote} transcript={transcript} />
      </div>
    </li>
  );
}

/** The rest of the brief, a list to a box. Constraints and risks are never shown to the client. */
const LISTS = [
  ["questions", "Open questions"],
  ["goals", "Goals"],
  ["users", "Who uses it"],
  ["integrations", "Connects to"],
  ["constraints", "Limits", "only you see these"],
  ["risks", "Risks", "only you see these"],
] as const;

function Check({ p, note, found, transcript, audience, bills }: { p: ProjectWithClient; note: Note; found: Found; transcript: Transcript; audience: Audience; bills: Set<string> }) {
  const now = parseStoredRequirements(p.requirements_json);
  const titles = new Map((now?.features ?? []).map((f) => [f.id, f.title]));
  const rest = LISTS.filter(([key]) => found[key].length);
  const asksSummary = Boolean(found.summary) && !now?.summary;
  return (
    <form method="post" action={`${meetingUrl(p.id, note.id)}/add`} id="check" class="stack" data-busy="Adding…">
      {foundNothing(found) && (
        <Empty>{found.source === "ai" ? "No new requirements or next steps in this one." : "No requirements or next steps stood out. Reading by keywords misses a lot, so check the transcript."}</Empty>
      )}
      {found.shifts.length > 0 && (
        <section class="card">
          <div class="card-head">
            <h2>Different from before</h2>
            <span class="muted small">Check which one is right</span>
          </div>
          <ul class="shifts">
            {found.shifts.map((s) => (
              <li>
                <p>
                  <span class="muted small">{s.on ? shortDate(s.on) : "Before"}</span> {s.before}
                </p>
                <p>
                  <span class="muted small">Now</span> {s.now}
                </p>
                <Quote words={s.quote} transcript={transcript} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {found.changes.length > 0 && (
        <section class="card">
          <div class="card-head">
            <h2>Updates to the project</h2>
            <span class="muted small">Untick anything that isn't right</span>
          </div>
          <ul class="founds">
            {found.changes.map((x, i) => (
              <ChangeRow x={x} i={i} transcript={transcript} bills={bills.has(x.id)} />
            ))}
          </ul>
        </section>
      )}
      {found.features.length > 0 && (
        <section class="card">
          <div class="card-head">
            <h2>Requirements</h2>
            <span class="muted small">Private until you share them</span>
          </div>
          <ul class="founds">
            {found.features.map((f, i) => (
              <FeatureRow p={p} f={f} i={i} transcript={transcript} titles={titles} />
            ))}
          </ul>
        </section>
      )}
      {found.steps.length > 0 && (
        <section class="card">
          <div class="card-head">
            <h2>Next steps</h2>
            <span class="muted small">The client sees theirs on their to-do list. Ours stay here.</span>
          </div>
          <ul class="founds">
            {found.steps.map((s, i) => (
              <StepRow p={p} s={s} i={i} transcript={transcript} />
            ))}
          </ul>
        </section>
      )}
      {(rest.length > 0 || asksSummary) && (
        <section class="card stack">
          <div class="card-head">
            <h2>For the brief</h2>
            <span class="muted small">One to a line. Delete what you don't want.</span>
          </div>
          {asksSummary && (
            <label>
              Summary
              <textarea name="summary" rows={2} maxlength={2000}>
                {found.summary}
              </textarea>
            </label>
          )}
          <div class="row found-lists">
            {rest.map(([key, label, note]) => (
              <label>
                <span>
                  {label} {note && <span class="opt">{note}</span>}
                </span>
                <textarea name={key} rows={Math.min(8, found[key].reduce((n, x) => n + Math.ceil(x.length / 48), 1))}>
                  {found[key].join("\n")}
                </textarea>
              </label>
            ))}
          </div>
        </section>
      )}
      <section class="card stack">
        <h2>Recap</h2>
        <textarea name="recap" rows={found.recap ? 6 : 3} maxlength={8000} aria-label="Recap" placeholder="What was decided, in a few lines">
          {found.recap}
        </textarea>
        <label class="check">
          <input type="checkbox" name="share_recap" value="1" /> Share this recap with the client
        </label>
        <label class="check">
          <input type="checkbox" name="share" value="1" /> Share the updated requirements with the client now
        </label>
        <NotifyField {...audience} />
        <div class="inline-actions">
          <button class="btn" type="submit">
            Add to the project
          </button>
        </div>
      </section>
    </form>
  );
}

/** What was added and changed, once it's done. */
function Added({ p, found }: { p: ProjectWithClient; found: Found }) {
  const steps = (owner: string) => found.steps.filter((s) => s.owner === owner);
  const base = `/admin/projects/${p.id}`;
  const by = (on: string | null) => (on ? `by ${shortDate(on)}` : "");
  const groups: [string, string, { title: string; href?: string; meta?: string }[]][] = [
    ["Updated", `${base}?tab=updates`, found.changes.map((x) => ({ title: x.title, meta: x.to === "moved" ? `now ${by(x.due_on)}` : [moveName(x), x.note].filter(Boolean).join(": ") }))],
    ["Requirements", requirementsUrl(p.id), found.features.map((f) => ({ title: f.title, href: `${base}/requirement/${f.match}` }))],
    ["On the client's to-do list", `${base}?tab=updates#tasks`, steps("client").map((s) => ({ title: s.title, meta: by(s.due_on) }))],
    ["Our next steps", `${base}?tab=updates#ours`, steps("team").map((s) => ({ title: s.title, meta: by(s.due_on) }))],
    ["Open questions", requirementsUrl(p.id), found.questions.map((title) => ({ title }))],
    ["Risks", requirementsUrl(p.id), found.risks.map((title) => ({ title }))],
  ];
  const filled = groups.filter(([, , items]) => items.length);
  if (!filled.length) return <Empty>Only the brief changed.</Empty>;
  return (
    <>
      {filled.map(([title, href, items]) => (
        <section class="card">
          <div class="card-head">
            <h2>{title}</h2>
            <a class="small" href={href}>
              Open
            </a>
          </div>
          <ul class="checklist was-added">
            {items.map((i) => (
              <li>
                {i.href ? <a href={i.href}>{i.title}</a> : <span>{i.title}</span>} {i.meta && <span class="muted small">{i.meta}</span>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

meetingRoutes.get("/:id/meetings/:noteId", async (c) => {
  const db = c.env.DB;
  const p = await getProject(db, c.req.param("id"));
  const note = p && (await getNote(db, p.id, c.req.param("noteId")));
  if (!p || !note) return c.notFound();
  const transcript = readTranscript(note.body);
  const found = parseFound(note.found_json);
  const checking = found && !note.applied_at;
  const day = note.met_on ?? note.created_at.slice(0, 10);
  const [near, drafts] = checking
    ? (
        await db.batch<Record<string, string>>([
          db
            .prepare(
              `SELECT id, title, found_json IS NOT NULL AND applied_at IS NULL AS waiting, COALESCE(met_on, substr(created_at, 1, 10)) AS day FROM notes
               WHERE project_id = ? AND id != ? AND kind IN ('meeting', 'call') AND COALESCE(title, '') NOT LIKE 'Recap: %' ORDER BY day DESC LIMIT 50`,
            )
            .bind(p.id, note.id),
          db.prepare("SELECT phase_id FROM invoices WHERE project_id = ? AND status = 'draft' AND phase_id IS NOT NULL").bind(p.id),
        ])
      ).map((r) => r.results ?? [])
    : [[], []];
  const unchecked = near!.find((n) => Number(n.waiting) && n.day! <= day);
  const newer = near!.find((n) => n.day! > day);
  const audience: Audience = { users: await listClientUsers(db, p.client_id), clientId: p.client_id, canEmail: emailConfigured(c.env) };
  const url = meetingUrl(p.id, note.id);
  const ai = aiConfigured(c.env);
  return c.html(
    <AdminLayout
      c={c}
      title={note.title || KINDS[note.kind as keyof typeof KINDS] || "Note"}
      actions={
        found && (
          <form method="post" action={`${url}/read`} data-busy="Reading it…" data-confirm={checking ? "Read it again? Changes you've made on this page will be lost." : "Read it again? It's compared with the project as it is now, and this list of what was added is replaced."}>
            <button class="btn btn-ghost" type="submit">
              Read it again
            </button>
          </form>
        )
      }
    >
      <p class="crumb">
        <a href={requirementsUrl(p.id)}>← {p.name}</a>
        <span class="muted">{shortDate(note.met_on ?? note.created_at)}</span>
        {transcript.speakers.length > 0 && <span class="muted">{names(transcript.speakers.slice(0, 8))}</span>}
        {checking ? <Badge status="open" label="To check" /> : note.applied_at && <Badge status="done" label={`Added ${shortDate(note.applied_at)}`} />}
      </p>
      {checking && found.problem && (
        <p class="flash flash-err" role="alert">
          {found.problem} These were picked out by keywords instead, so check them closely or read it again.
        </p>
      )}
      {unchecked && (
        <p class="flash flash-info" role="status">
          What was found on {shortDate(unchecked.day!)} hasn't been added yet. <a href={meetingUrl(p.id, unchecked.id!)}>Check that one first</a>, then read this one again.
        </p>
      )}
      {newer && (
        <p class="flash flash-info" role="status">
          There's a newer meeting, <a href={meetingUrl(p.id, newer.id!)}>{shortDate(newer.day!)}</a>. Where the two disagree, go with that one.
        </p>
      )}
      {found?.standing && <StandingCard s={found.standing} comparison={found.comparison} past={!checking} />}
      <div class="grid-wide-left meeting">
        <div class="stack">
          {checking && !found.problem && found.source === "quick" && !ai && <KeywordNote />}
          {!found && (
            <form method="post" action={`${url}/read`} class="card stack" data-busy="Reading it. This can take a minute…">
              <p>Nothing has been taken from this yet.</p>
              {!ai && <KeywordNote />}
              <div>
                <button class="btn" type="submit">
                  Find requirements and next steps
                </button>
              </div>
            </form>
          )}
          {checking && <Check p={p} note={note} found={found} transcript={transcript} audience={audience} bills={new Set(drafts!.map((x) => x.phase_id!))} />}
          {found && !checking && <Added p={p} found={found} />}
        </div>
        <div class="stack meeting-side">
          {!checking && found?.recap && (
            <section class="card">
              <h2>Recap</h2>
              <p class="recap">{found.recap}</p>
            </section>
          )}
          <section class="card">
            <h2>{transcript.speakers.length ? "Transcript" : "Notes"}</h2>
            <ol class="turns" tabindex={0} aria-label="Transcript">
              {transcript.turns.map((t, i) => (
                <li id={`t${i}`}>
                  {t.speaker && t.speaker !== transcript.turns[i - 1]?.speaker && <strong>{t.speaker}</strong>}
                  <p>{t.text}</p>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </AdminLayout>,
  );
});

meetingRoutes.post("/:id/meetings/:noteId/read", async (c) => {
  const p = await getProject(c.env.DB, c.req.param("id"));
  const note = p && (await getNote(c.env.DB, p.id, c.req.param("noteId")));
  if (!p || !note) return c.notFound();
  await readMeeting(c, p, note);
  return c.redirect(meetingUrl(p.id, note.id), 303);
});

/* ---------------- Adding it ---------------- */

/** What's ticked, as it was edited on the page. */
function picked(found: Found, form: Form): Picked & { steps: FoundStep[]; changes: Change[] } {
  const priority = (v: unknown, was: Priority): Priority => (PRIORITIES.includes(v as Priority) ? (v as Priority) : was);
  const kept = (key: string) => lines(text(form, key, 20000)).map((l) => l.slice(0, 500));
  return {
    changes: found.changes.flatMap((x, i) => {
      if (form[`c${i}`] !== "1") return [];
      const to = typeof form[`c${i}_to`] === "string" && Object.hasOwn(MOVES[x.kind], form[`c${i}_to`] as string) ? (form[`c${i}_to`] as string) : x.to;
      const due = form[`c${i}_due`];
      return [{ ...x, to, due_on: to === "moved" && isDay(due) ? due : null, note: typeof form[`c${i}_note`] === "string" ? text(form, `c${i}_note`, 500) : x.note }];
    }),
    features: found.features.flatMap((f, i) =>
      form[`f${i}`] === "1"
        ? [
            {
              ...f,
              title: f.match ? f.title : text(form, `f${i}_title`, 80) || f.title,
              priority: priority(form[`f${i}_priority`], f.priority),
              detail: text(form, `f${i}_detail`, 400),
              description: text(form, `f${i}_description`, 8000).replace(/\r\n/g, "\n"),
              done: kept(`f${i}_done`),
            },
          ]
        : [],
    ),
    steps: found.steps.flatMap((s, i) => {
      const [owner, due, title] = [form[`s${i}_owner`], form[`s${i}_due`], text(form, `s${i}_title`, 150)];
      return form[`s${i}`] === "1" && title ? [{ ...s, title, owner: isOwner(owner) ? owner : s.owner, due_on: isDay(due) ? due : null, detail: text(form, `s${i}_detail`, 2000) }] : [];
    }),
    summary: text(form, "summary", 2000),
    questions: kept("questions"),
    goals: kept("goals"),
    users: kept("users"),
    integrations: kept("integrations"),
    constraints: kept("constraints"),
    risks: kept("risks"),
  };
}

/** What's been done, moved or started since. Each only counts if it's still there and still open. */
async function applyChanges(c: Context<AppEnv>, p: ProjectWithClient, changes: Change[], requirements: Set<string>) {
  const db = c.env.DB;
  const s = c.get("settings");
  const of = (kind: Change["kind"]) => changes.filter((x) => x.kind === kind);
  const [theirs, ours, phases] = await Promise.all([listTasks(db, p.id), listTeamTasks(db, p.id), getPhases(db, p.id)]);
  for (const x of of("task")) {
    const t = theirs.find((y) => y.id === x.id && !y.done_at);
    if (t) await (x.to === "done" ? setTaskDone(db, t, `${s.business_name} team`) : saveTask(db, p.id, t.id, { title: t.title, detail: t.detail, due_on: x.due_on }));
  }
  for (const x of of("ours")) {
    const t = ours.find((y) => y.id === x.id && !y.done_at);
    if (t) await (x.to === "done" ? setTeamTaskDone(db, p.id, t.id, true) : saveTeamTask(db, p.id, t.id, { title: t.title, detail: t.detail, due_on: x.due_on }));
  }
  for (const x of of("requirement")) {
    if (!isBuildStatus(x.to) || !requirements.has(x.id)) continue;
    await setBuildStatus(db, p.id, x.id, x.to);
    await logActivity(db, p.id, "requirements", `${x.title}: ${BUILD_STATUSES[x.to].toLowerCase()}`);
  }
  // In order, because a new date for one phase moves every phase after it.
  for (const [i, phase] of phases.entries()) {
    const x = of("phase").find((y) => y.id === phase.id);
    if (!x) continue;
    if (x.to === "done" || x.to === "in_progress") await setPhaseStatus(db, s, phase, x.to);
    else if (x.due_on && p.start_date) {
      const start = scheduleTimeline(phases, p.start_date).phases[i]!.start;
      const days = Math.max(1, Math.round((Date.parse(x.due_on) - Date.parse(start)) / 86_400_000) + 1);
      phase.weeks = Math.round((days / 7) * 100) / 100;
      await db.prepare("UPDATE phases SET weeks = ? WHERE id = ?").bind(phase.weeks, phase.id).run();
      await logActivity(db, p.id, "phase", `Phase “${phase.name}” now ends ${shortDate(x.due_on)}`);
    }
  }
}

meetingRoutes.post("/:id/meetings/:noteId/add", async (c) => {
  const db = c.env.DB;
  const p = await getProject(db, c.req.param("id"));
  const note = p && (await getNote(db, p.id, c.req.param("noteId")));
  const found = note && parseFound(note.found_json);
  if (!p || !note || !found) return c.notFound();
  const url = meetingUrl(p.id, note.id);
  if (note.applied_at) return back(c, url, "This was already added.");
  const form = await c.req.parseBody();
  const picks = picked(found, form);
  const recap = text(form, "recap", 8000);
  const sharesRecap = form.share_recap === "1" && Boolean(recap);
  const now = parseStoredRequirements(p.requirements_json);
  const undated = picks.changes.find((x) => x.to === "moved" && !x.due_on);
  if (undated) return back(c, url, undefined, `Give “${undated.title}” its new date, or untick it.`);
  const merged = addToRequirements(now, picks, note.body);
  const { added, changed } = merged;
  const req = changeBrief(merged.req, picks.changes);
  const briefChanged = JSON.stringify(req) !== JSON.stringify(now);
  if (!briefChanged && !picks.steps.length && !picks.changes.length && !sharesRecap) return back(c, url, undefined, "Tick at least one thing to add.");

  // Only one press counts, however many times it's sent.
  const mine = await db.prepare("UPDATE notes SET applied_at = ? WHERE id = ? AND applied_at IS NULL").bind(nowIso(), note.id).run();
  if (!mine.meta.changes) return back(c, url, "This was already added.");
  if (briefChanged && !(await saveRequirements(db, p.id, req, "manual"))) {
    await db.prepare("UPDATE notes SET applied_at = NULL WHERE id = ?").bind(note.id).run();
    return back(c, url, undefined, "The brief would be too long to save. Shorten some of the write-ups.");
  }
  await applyChanges(c, p, picks.changes, new Set(req.features.map((f) => f.id)));
  // Client steps and ours, in the order they're listed.
  for (const s of picks.steps) await (s.owner === "client" ? saveTask : saveTeamTask)(db, p.id, null, { title: s.title, detail: s.detail || null, due_on: s.due_on });
  const share = form.share === "1" && Boolean(req.features.length || req.summary);
  if (share) await shareRequirements(db, p.id, true);
  if (sharesRecap)
    await db
      .prepare("INSERT INTO notes (id, project_id, kind, title, body, met_on, shared_at) VALUES (?, ?, 'meeting', ?, ?, ?, ?)")
      .bind(randomId(), p.id, `Recap: ${note.title || `${KINDS[note.kind as keyof typeof KINDS] ?? "Meeting"}, ${shortDate(note.met_on ?? note.created_at)}`}`.slice(0, 200), recap, note.met_on, nowIso())
      .run();

  const theirs = picks.steps.filter((s) => s.owner === "client");
  const counts = { features: added, changed, client: theirs.length, team: picks.steps.length - theirs.length, questions: merged.req.questions.length - (now?.questions.length ?? 0), updates: picks.changes.length };
  const ids = new Map(req.features.map((f) => [f.title.toLowerCase(), f.id]));
  const left = [...found.features.filter((f, i) => !f.match && form[`f${i}`] !== "1"), ...found.steps.filter((_, i) => form[`s${i}`] !== "1")].map((x) => x.title);
  const record: Found = { ...found, ...picks, left, recap, features: picks.features.map((f) => ({ ...f, match: f.match || (ids.get(f.title.toLowerCase()) ?? "") })) };
  await db.prepare("UPDATE notes SET found_json = ? WHERE id = ?").bind(JSON.stringify(record), note.id).run();

  const parts = [
    counts.updates && many(counts.updates, "update"),
    counts.features && many(counts.features, "new requirement"),
    counts.changed && `more detail on ${many(counts.changed, "requirement")}`,
    counts.client && `${many(counts.client, "to-do")} for the client`,
    counts.team && `${many(counts.team, "next step")} for us`,
    counts.questions > 0 && many(counts.questions, "open question"),
  ].filter((x): x is string => Boolean(x));
  await logActivity(db, p.id, "note", `From ${note.title || "a meeting"}: ${parts.length ? names(parts) : "brief updated"}`);
  await touchProject(db, p.id);

  let emailed = 0;
  const ready = picks.changes.filter((x) => x.kind === "requirement" && x.to === "ready").map((x) => x.title);
  if (form.notify && (theirs.length || ready.length || sharesRecap || share)) {
    const body = [
      sharesRecap && recap,
      theirs.length && `What we need from you:\n${theirs.map((s) => `- ${s.title}${s.due_on ? ` (by ${shortDate(s.due_on)})` : ""}`).join("\n")}`,
      ready.length && `Ready to try: ${names(ready)}. Tell us if it works.`,
      share && "The requirements are up to date in your portal.",
    ];
    const path = `/portal/projects/${p.id}${theirs.length ? "/todo" : "/requirements"}`;
    emailed = await emailClient(c, p, `${p.name}: from our ${note.kind === "call" ? "call" : "meeting"}`, body.filter(Boolean).join("\n\n"), path);
  }
  return back(c, url, `Added${parts.length ? `: ${names(parts)}` : ""}.${share ? " The client sees the new requirements." : ""}${sharesRecap ? " The recap is shared." : ""}${told(emailed)}`);
});
