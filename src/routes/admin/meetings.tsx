import { Hono } from "hono";
import type { Context } from "hono";
import type { AppEnv } from "../../env";
import { listClientUsers } from "../../lib/accounts";
import { AIError, aiConfigured, readMeetingAI } from "../../lib/ai";
import { emailConfigured } from "../../lib/email";
import { type Change, MOVES, changeBrief } from "../../lib/compare";
import { type Found, type FoundStep, type Picked, addToRequirements, foundNothing, isOwner, parseFound, readMeetingQuick } from "../../lib/meetings";
import { scheduleTimeline } from "../../lib/planning";
import { projectName } from "../../lib/portal";
import { BUILD_STATUSES, isBuildStatus, listTasks, listTeamTasks, saveTask, saveTeamTask, setBuildStatus, setTaskDone, setTeamTaskDone } from "../../lib/progress";
import { PRIORITIES, type Priority, parseStoredRequirements } from "../../lib/requirements";
import { getPhases, getProject, logActivity, setPhaseStatus, touchProject } from "../../lib/services";
import { projectState } from "../../lib/standing";
import { MAX_TRANSCRIPT, type Transcript, isDay, keepText, readTranscript } from "../../lib/transcript";
import type { Note, ProjectWithClient } from "../../lib/types";
import { dayOf, formatDate, lines, nowIso, randomId, shortDate, todayIso } from "../../lib/util";
import { type Upload, readUploads, saveFiles, saveRequirements, shareRequirements } from "../../lib/workspace";
import { AdminLayout, Badge, Empty, Section, Stats, back } from "../../views/admin-layout";
import { AttachField, Clip } from "../../views/files";
import { ChangeTable, FeatureTable, ShiftTable, StandingBoard, StepList, StepTable, TranscriptPanel, pairShifts } from "../../views/meeting";
import { Icon } from "../../views/portal-ui";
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

type PickProject = { id: string; name: string; client_name: string };

function MeetingForm({ ai, projects, about }: { ai: boolean; projects: PickProject[]; about?: string }) {
  return (
    <form method="post" action="/admin/meetings/new" enctype="multipart/form-data" class="grid-wide-left" id="add-meeting" data-busy="Reading it. This can take a minute…">
      <div class="card stack">
        <label>
          Transcript or notes
          <textarea name="body" rows={20} required data-transcript placeholder="Paste it from Zoom, Teams, Google Meet or anywhere else. Your own notes work too." />
        </label>
        {/* Shown by admin.js, which reads the file into the box above. */}
        <label class="attach-pick" data-open-transcript hidden>
          <input type="file" accept=".txt,.vtt,.srt,.md,.docx" />
          <Clip />
          <span>Open a transcript file</span>
        </label>
      </div>
      <div class="card stack">
        <label>
          Project
          <select name="project" required>
            {projects.length !== 1 && <option value="">Choose one</option>}
            {projects.map((p) => (
              <option value={p.id} selected={p.id === about}>
                {projectName(p.name, p.client_name)} · {p.client_name}
              </option>
            ))}
          </select>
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
        <div>
          <span class="label">
            Files <span class="opt">optional</span>
          </span>
          <AttachField />
        </div>
        <label class="check">
          <input type="checkbox" name="share" value="1" /> Let the client read all of this
        </label>
        {!ai && <KeywordNote />}
        <div class="stack-tight">
          <button class="btn btn-wide" type="submit" name="read" value="1">
            Find requirements and next steps
          </button>
          <button class="btn btn-ghost btn-wide" type="submit" name="read" value="">
            Just save it
          </button>
        </div>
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
    met: note.met_on ?? dayOf(note.created_at),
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

newMeetingRoutes.get("/new", async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT p.id, p.name, COALESCE(NULLIF(c.company, ''), c.name) AS client_name FROM projects p JOIN clients c ON c.id = p.client_id WHERE p.status != 'lost' ORDER BY p.updated_at DESC LIMIT 200",
  ).all<{ id: string; name: string; client_name: string }>();
  const about = results?.find((p) => p.id === c.req.query("project"));
  return c.html(
    <AdminLayout
      c={c}
      title="Add a meeting"
      crumbs={about && [`/admin/projects/${about.id}`, projectName(about.name, about.client_name)]}
      actions={
        <a class="btn btn-ghost" href="/admin/projects/new">
          New client or project
        </a>
      }
    >
      {results?.length ? (
        <MeetingForm ai={aiConfigured(c.env)} projects={results} about={about?.id} />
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
  return addMeeting(c, p, parsed, `/admin/meetings/new?project=${p.id}`);
});

/* ---------------- Checking what was found ---------------- */

/** The rest of the brief, a list to a box. Constraints and risks are never shown to the client. */
const LISTS = [
  ["questions", "Open questions"],
  ["goals", "Goals"],
  ["users", "Who uses it"],
  ["integrations", "Connects to"],
  ["constraints", "Limits", "only you see these"],
  ["risks", "Risks", "only you see these"],
] as const;

const tally = (parts: [number, string][]) => parts.flatMap(([n, name]) => (n ? [`${n} ${name}`] : [])).join(", ");

/** How much was found, each number leading to its table. */
function Figures({ found, client, done = false }: { found: Found; client: string; done?: boolean }) {
  const to = (...moves: string[]) => found.changes.filter((x) => moves.includes(x.to)).length;
  const more = found.features.filter((f) => f.match).length;
  const ours = found.steps.filter((x) => x.owner === "team").length;
  const theirs = found.steps.length - ours;
  const brief = found.questions.length + found.risks.length;
  const [updates, reqs, steps, kept] = done ? ["Updated", "Requirements added", "Next steps added", "Questions and risks added"] : ["Updates to the project", "Requirements", "Next steps", "Questions and risks"];
  return (
    <Stats
      items={[
        { label: steps!, value: String(found.steps.length), sub: tally([[ours, "for our team"], [theirs, `for ${client}`]]) || "None", href: "#steps", icon: "todo", tone: "blue" },
        { label: updates!, value: String(found.changes.length), sub: tally([[to("done"), "done"], [to("moved"), "moved"], [to("answered", "closed"), "settled"], [to("changed", "building", "ready", "in_progress"), "changed"], [to("dropped"), "to take out"]]) || "None", href: "#updates", icon: "update", tone: "green" },
        { label: reqs!, value: String(found.features.length), sub: done ? "In the brief" : tally([[found.features.length - more, "new"], [more, "with more detail"]]) || "None", href: "#requirements", icon: "requests", tone: "violet" },
        { label: kept!, value: String(brief), sub: tally([[found.questions.length, found.questions.length === 1 ? "question" : "questions"], [found.risks.length, found.risks.length === 1 ? "risk" : "risks"]]) || "None", href: "#brief", icon: "flag", tone: found.risks.length ? "red" : "grey" },
      ]}
    />
  );
}

function Check({ p, note, found, transcript, audience, bills }: { p: ProjectWithClient; note: Note; found: Found; transcript: Transcript; audience: Audience; bills: Set<string> }) {
  const now = parseStoredRequirements(p.requirements_json);
  const titles = new Map((now?.features ?? []).map((f) => [f.id, f.title]));
  const rest = LISTS.filter(([key]) => found[key].length);
  const asksSummary = Boolean(found.summary) && !now?.summary;
  const { of: before, alone } = pairShifts(found);
  const noteUrl = (id: string) => meetingUrl(p.id, id);
  return (
    <form method="post" action={`${meetingUrl(p.id, note.id)}/add`} id="check" data-busy="Adding…">
      {foundNothing(found) && (
        <Empty>{found.source === "ai" ? "No new requirements or next steps in this one." : "No requirements or next steps stood out. Reading by keywords misses a lot, so check the transcript."}</Empty>
      )}
      {found.steps.length > 0 && (
        <Section title="Next steps" id="steps" count={found.steps.length} note={`${p.client_name} sees theirs on their to-do list. Ours stay here.`}>
          <StepTable steps={found.steps} transcript={transcript} client={p.client_name} noteUrl={noteUrl} />
        </Section>
      )}
      {found.changes.length > 0 && (
        <Section title="Updates to the project" id="updates" count={found.changes.length} note="Untick anything that isn't right">
          <ChangeTable changes={found.changes} before={before} transcript={transcript} bills={bills} />
        </Section>
      )}
      {alone.length > 0 && (
        <Section title="Different from before" id="different" count={alone.length} note="Check which one is right">
          <ShiftTable shifts={alone} transcript={transcript} />
        </Section>
      )}
      {found.features.length > 0 && (
        <Section title="Requirements" id="requirements" count={found.features.length} note="Private until you share them">
          <FeatureTable p={p} found={found} before={before} transcript={transcript} titles={titles} noteUrl={noteUrl} />
        </Section>
      )}
      {(rest.length > 0 || asksSummary) && (
        <Section title="For the brief" id="brief" note="One to a line. Delete what you don't want.">
          <div class="card stack">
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
                  <textarea name={key} rows={Math.max(3, found[key].length)}>
                    {found[key].join("\n")}
                  </textarea>
                </label>
              ))}
            </div>
          </div>
        </Section>
      )}
      <Section title="Recap" id="recap" note="What was decided, in a few lines">
        <div class="card recap-card">
          <textarea name="recap" rows={found.recap ? 6 : 3} maxlength={8000} aria-label="Recap" placeholder="What was decided, in a few lines">
            {found.recap}
          </textarea>
          <div class="stack-tight">
            <label class="check">
              <input type="checkbox" name="share_recap" value="1" /> Share this recap with the client
            </label>
            <label class="check">
              <input type="checkbox" name="share" value="1" /> Share the updated requirements with the client now
            </label>
            <NotifyField {...audience} />
          </div>
        </div>
      </Section>
      <div class="check-bar">
        <p data-ticked>Nothing changes until you add it.</p>
        <button class="btn" type="submit">
          Add to the project
        </button>
      </div>
    </form>
  );
}

/** What was added and changed, once it's done. */
function Added({ p, found, transcript, client }: { p: ProjectWithClient; found: Found; transcript: Transcript; client: string }) {
  const base = `/admin/projects/${p.id}`;
  const open = (href: string, label: string) => (
    <a class="sect-link" href={href}>
      {label}
    </a>
  );
  const kept = (["questions", "risks"] as const).filter((key) => found[key].length);
  if (!found.changes.length && !found.features.length && !found.steps.length && !kept.length) return <Empty>Only the brief changed.</Empty>;
  return (
    <>
      {found.steps.length > 0 && (
        <Section title="Next steps" id="steps" count={found.steps.length} actions={open(`${base}?tab=tasks`, "Open tasks")}>
          <StepList steps={found.steps} client={client} today={todayIso()} />
        </Section>
      )}
      {found.changes.length > 0 && (
        <Section title="Updated" id="updates" count={found.changes.length}>
          <ChangeTable changes={found.changes} before={pairShifts(found).of} transcript={transcript} edit={false} />
        </Section>
      )}
      {found.features.length > 0 && (
        <Section title="Requirements" id="requirements" count={found.features.length} actions={open(requirementsUrl(p.id), "Open requirements")}>
          <div class="sheet">
            <table class="table">
              <thead>
                <tr>
                  <th>Requirement</th>
                  <th>Priority</th>
                </tr>
              </thead>
              <tbody>
                {found.features.map((f) => (
                  <tr class="t-violet">
                    <td class="col-main">
                      <a href={`${base}/requirement/${f.match}`}>{f.title}</a>
                      {f.detail && <span class="row-detail">{f.detail}</span>}
                    </td>
                    <td>{{ must: "Must have", should: "Should have", could: "Nice to have" }[f.priority]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
      {kept.length > 0 && (
        <div class={kept.length > 1 ? "grid-2" : ""} id="brief">
          {kept.map((key) => (
            <Section title={key === "questions" ? "Open questions" : "Risks"} count={found[key].length}>
              <ul class="sheet lines">
                {found[key].map((x) => (
                  <li>{x}</li>
                ))}
              </ul>
            </Section>
          ))}
        </div>
      )}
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
  const day = note.met_on ?? dayOf(note.created_at);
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
  const title = note.title || KINDS[note.kind as keyof typeof KINDS] || "Note";
  return c.html(
    <AdminLayout
      c={c}
      title={title}
      crumbs={[requirementsUrl(p.id), p.name]}
      heading={
        <div class="page-heading">
          <h1>{title}</h1>
          {checking ? <Badge status="open" label="To check" /> : note.applied_at && <Badge status="done" label={`Added ${shortDate(note.applied_at)}`} />}
        </div>
      }
      sub={
        <span class="project-head">
          <span>{formatDate(day)}</span>
          {transcript.speakers.length > 0 && <span>{names(transcript.speakers.slice(0, 8))}</span>}
        </span>
      }
      actions={
        <>
          {found && (
            <form method="post" action={`${url}/read`} data-busy="Reading it…" data-confirm={checking ? "Read it again? Changes you've made on this page will be lost." : "Read it again? It's compared with the project as it is now, and this list of what was added is replaced."}>
              <button class="btn btn-ghost" type="submit">
                Read it again
              </button>
            </form>
          )}
          <button type="button" class="btn btn-ghost" popovertarget="transcript">
            <Icon name="proposal" />
            {transcript.speakers.length ? "Transcript" : "Notes"}
          </button>
        </>
      }
    >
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
      {checking && !found.problem && found.source === "quick" && !ai && (
        <div class="flash flash-info">
          <KeywordNote />
        </div>
      )}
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
      {found && <Figures found={found} client={p.client_name} done={!checking} />}
      {!checking && found?.recap && (
        <Section title="Recap">
          <p class="card recap">{found.recap}</p>
        </Section>
      )}
      {found && !checking && <Added p={p} found={found} transcript={transcript} client={p.client_name} />}
      {found?.standing && <StandingBoard s={found.standing} comparison={found.comparison} changes={found.changes} past={!checking} client={p.client_name} />}
      {checking && <Check p={p} note={note} found={found} transcript={transcript} audience={audience} bills={new Set(drafts!.map((x) => x.phase_id!))} />}
      <TranscriptPanel transcript={transcript} />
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
