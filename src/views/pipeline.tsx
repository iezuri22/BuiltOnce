import { type PipelineProject, STAGES } from "../lib/pipeline";
import { projectName, roadmap } from "../lib/portal";
import type { Phase, ProjectStatus } from "../lib/types";
import { addDays, compactMoney, formatMoney, shortDate } from "../lib/util";
import { Badge, Mark } from "./admin-layout";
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

/** Every project with dates on one calendar, a bar for each phase, in the order they come. */
export function ProjectCalendar({ projects, today }: { projects: PipelineProject[]; today: string }) {
  const rows = projects.filter((p) => p.plan && (p.status === "active" || p.plan.end >= addDays(today, -21)));
  if (!rows.length) return null;
  const starts = rows.map((p) => p.plan!.segments[0]!.start).sort();
  const ends = rows.map((p) => p.plan!.end).sort();
  const earliest = addDays(today, -75);
  const from = starts[0]! < earliest ? earliest : starts[0]!;
  const last = ends.at(-1)! < today ? today : ends.at(-1)!;
  const span = new TimeSpan(from, addDays(last, 4));
  return (
    <div class="sheet road road-projects">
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

/** One project's phases on a calendar. */
export function PhaseCalendar({ phases, start, today }: { phases: Phase[]; start: string; today: string }) {
  const plan = roadmap(phases, start, today);
  const span = new TimeSpan(plan.segments[0]!.start, addDays(plan.end, 2));
  return (
    <div class="sheet road road-phases">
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
          <span class="road-end">
            <Badge status={s.phase.status} />
          </span>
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
