import { type PipelineProject, STAGES, nextStep } from "../lib/pipeline";
import { projectName, roadmap } from "../lib/portal";
import type { Phase, ProjectStatus } from "../lib/types";
import { addDays, compactMoney, dayOf, formatMoney, shortDate } from "../lib/util";
import { Badge, Mark, Steps } from "./admin-layout";
import { Bar, TimeAxis, TimeSpan } from "./portal-ui";

const org = (p: Pick<PipelineProject, "client_name" | "client_company">) => p.client_company || p.client_name;

/** The name over the client, beside the client's mark. */
export function ProjectName({ p, tab = "" }: { p: PipelineProject; tab?: string }) {
  return (
    <span class="with-mark">
      <Mark name={org(p)} />
      <span>
        <a href={`/admin/projects/${p.id}${tab && `?tab=${tab}`}`}>{projectName(p.name, org(p))}</a>
        <small>{org(p)}</small>
      </span>
    </span>
  );
}

/** How many projects are at each stage and what they add up to. Each one filters the list. */
export function StageFilter({ projects, current }: { projects: PipelineProject[]; current?: string }) {
  return (
    <ol class="stages stages-pick">
      {STAGES.map(([key, label]) => {
        const mine = projects.filter((p) => p.status === key);
        const value = mine.reduce((sum, p) => sum + p.value_cents, 0);
        const on = current === key;
        return (
          <li class={`s-${key}${mine.length ? "" : " is-empty"}${on ? " is-on" : ""}`}>
            <a href={on ? "/admin/projects" : `/admin/projects?status=${key}`} aria-current={on ? "true" : undefined}>
              <strong>{label}</strong>
              <b>{mine.length}</b>
              <small>{value ? compactMoney(value) : mine.length ? "No plan yet" : "None"}</small>
            </a>
          </li>
        );
      })}
    </ol>
  );
}

/** Where one project is along the same stages. */
export function StageTrack({ status, note }: { status: ProjectStatus; note?: Partial<Record<ProjectStatus, string>> }) {
  const at = STAGES.findIndex(([key]) => key === status);
  if (at < 0) return null;
  return (
    <ol class="stages stages-track">
      {STAGES.map(([key, label], i) => (
        <li class={i < at ? "is-past" : i === at ? `s-${key} is-now` : "is-later"} aria-current={i === at ? "step" : undefined}>
          <span>
            <strong>{label}</strong>
            <small>{note?.[key] ?? (i < at ? "Done" : i === at ? "Now" : "Next")}</small>
          </span>
        </li>
      ))}
    </ol>
  );
}

export function CalendarKey() {
  return (
    <span class="key">
      <i class="key-done" /> Done <i class="key-now" /> Under way <i class="key-next" /> To come
    </span>
  );
}

/** Every project with dates on one calendar, a bar for each phase. */
export function ProjectCalendar({ projects, today }: { projects: PipelineProject[]; today: string }) {
  const rows = projects.filter((p) => p.plan && (p.status === "active" || p.plan.end >= addDays(today, -21))).sort((a, b) => a.plan!.end.localeCompare(b.plan!.end));
  if (!rows.length) return null;
  const starts = rows.map((p) => p.plan!.segments[0]!.start).sort();
  const ends = rows.map((p) => p.plan!.end).sort();
  const earliest = addDays(today, -75);
  const from = starts[0]! < earliest ? earliest : starts[0]!;
  const last = ends.at(-1)! < today ? today : ends.at(-1)!;
  const span = new TimeSpan(from, addDays(last, 4));
  return (
    <div class="sheet road">
      <TimeAxis span={span} today={today} />
      {rows.map((p) => {
        const now = p.plan!.segments[p.plan!.current];
        const late = now && now.end < today;
        return (
          <div class="road-row">
            <ProjectName p={p} tab="plan" />
            <span class="track">
              {p.plan!.segments.map((s) => (
                <Bar seg={s} span={span} label />
              ))}
            </span>
            <span class="road-end">
              <strong>{shortDate(p.plan!.end)}</strong>
              <small class={late ? "is-late" : ""}>{late ? `${now.phase.name} is late` : p.status === "active" ? "Finishes" : "Finished"}</small>
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** One project's phases on a calendar, with room beside each for what can be done about it. */
export function PhaseCalendar({ phases, start, today, actions }: { phases: Phase[]; start: string; today: string; actions?: (phase: Phase) => any }) {
  const plan = roadmap(phases, start, today);
  const span = new TimeSpan(plan.segments[0]!.start, addDays(plan.end, 2));
  return (
    <div class={actions ? "sheet road road-phases road-acts" : "sheet road road-phases"}>
      <TimeAxis span={span} today={today} />
      {plan.segments.map((s) => (
        <div class="road-row">
          <span class="road-name">
            <strong>{s.phase.name}</strong>
            <small class={s.state === "now" && s.end < today ? "is-late" : ""}>
              {shortDate(s.start)} to {shortDate(s.end)}
            </small>
          </span>
          <span class="track">
            <Bar seg={s} span={span} />
          </span>
          <span class="road-end">{actions ? actions(s.phase) : <Badge status={s.phase.status} />}</span>
        </div>
      ))}
    </div>
  );
}

/** Paid, due and still to come, out of everything planned. */
export function MoneyBar({ total, paid, due }: { total: number; paid: number; due: number }) {
  const all = Math.max(total, paid + due, 1);
  return (
    <span class="money-bar" role="img" aria-label={`${formatMoney(paid)} paid, ${formatMoney(due)} due, of ${formatMoney(total)}`}>
      <i class="is-paid" style={`width:${(paid / all) * 100}%`} />
      <i class="is-due" style={`width:${(due / all) * 100}%`} />
    </span>
  );
}

export function ProjectTable({ projects, today }: { projects: PipelineProject[]; today: string }) {
  return (
    <div class="sheet">
      <table class="table projects">
        <thead>
          <tr>
            <th>Project</th>
            <th>Stage</th>
            <th>Phase</th>
            <th>Tasks</th>
            <th>Paid</th>
            <th>Next</th>
          </tr>
        </thead>
        <tbody>
          {projects.map((p) => {
            const next = nextStep({ ...p, hasRequirements: Boolean(p.requirements_json), phases: p.phases.length, care: Boolean(p.care) });
            const now = p.phases.find((x) => x.status === "in_progress") ?? p.phases.find((x) => x.status === "planned");
            const seg = p.plan?.segments.find((s) => s.phase.id === now?.id);
            const done = p.phases.filter((x) => x.status === "done").length;
            const base = `/admin/projects/${p.id}`;
            return (
              <tr class={`s-${p.status}`}>
                <td class="col-main">
                  <ProjectName p={p} />
                </td>
                <td>
                  <Badge status={p.status} />
                </td>
                <td>
                  {p.phases.length ? (
                    <>
                      <span class="cell-line">{now ? now.name : "All done"}</span>
                      <Steps states={p.phases.map((x) => x.status)} label={`${done} of ${p.phases.length} phases done`} />
                      <small class={seg && seg.end < today ? "is-late" : ""}>{seg ? `Ends ${shortDate(seg.end)}` : `${done} of ${p.phases.length} phases done`}</small>
                    </>
                  ) : (
                    <span class="muted">No plan yet</span>
                  )}
                </td>
                <td>
                  {p.open_tasks ? (
                    <a class="cell-count" href={`${base}?tab=tasks`}>
                      <b>{p.open_tasks}</b> open
                      {p.late_tasks > 0 && <small class="is-late">{p.late_tasks} late</small>}
                    </a>
                  ) : (
                    <span class="muted">None</span>
                  )}
                </td>
                <td>
                  {p.value_cents || p.paid_cents || p.due_cents ? (
                    <>
                      <span class="cell-line num">
                        {formatMoney(p.paid_cents)}
                        {p.value_cents > 0 && <span class="muted"> of {formatMoney(p.value_cents)}</span>}
                      </span>
                      <MoneyBar total={p.value_cents} paid={p.paid_cents} due={p.due_cents} />
                      {p.due_cents > 0 && <small class={p.overdue ? "is-late" : ""}>{`${formatMoney(p.due_cents)} ${p.overdue ? "overdue" : "due"}`}</small>}
                    </>
                  ) : (
                    <span class="muted">Not priced yet</span>
                  )}
                </td>
                <td class="col-act">
                  {next ? (
                    <a class={next.waiting || next.short === "On plan" ? "act act-quiet" : "act act-go"} href={`${base}?tab=${next.tab}`}>
                      {next.short}
                    </a>
                  ) : (
                    <span class="muted">Updated {shortDate(dayOf(p.updated_at))}</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
