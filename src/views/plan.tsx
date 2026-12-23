import { roadmap } from "../lib/portal";
import type { Invoice, Phase } from "../lib/types";
import { addDays, compactMoney, formatMoney, lines, shortDate } from "../lib/util";
import { Badge, LinesField, Panel } from "./admin-layout";
import { daysLate, many } from "./board";
import { Bar, Icon, TimeAxis, TimeSpan } from "./portal-ui";

/** The plan: each phase on one line, with the one thing to do about it. Pressing a phase opens everything in it. */

export interface PlanProps {
  /** The project's own page. */
  base: string;
  phases: Phase[];
  start: string;
  /** False when nobody has set a start date, and this is a guess. */
  dated: boolean;
  today: string;
  rate: number;
  invoice: (phaseId: string) => Invoice | undefined;
}

/** "3 weeks", or "18 days" when it isn't whole weeks. */
export function howLong(days: number): string {
  if (days % 7 === 0) return many(days / 7, "week");
  return days > 60 ? `About ${many(Math.round(days / 7), "week")}` : many(days, "day");
}

const BILLED: Partial<Record<Invoice["status"], string>> = { paid: "Paid", open: "Not paid yet", draft: "Billed at the start" };

export function PlanList({ base, phases, start, today, invoice, rate }: PlanProps) {
  const plan = roadmap(phases, start, today);
  const span = new TimeSpan(plan.segments[0]!.start, addDays(plan.end, 2));
  const working = plan.current >= 0;
  const first = phases.find((x) => x.status === "planned");
  const total = phases.reduce((sum, x) => sum + x.price_cents, 0);
  const hours = phases.reduce((sum, x) => sum + x.hours, 0);
  return (
    <div class="sheet plan">
      <div class="road road-plan">
        <TimeAxis span={span} today={today} />
        {plan.segments.map((s) => {
          const x = s.phase;
          const bill = invoice(x.id);
          const late = s.state === "now" && s.end < today;
          const left = daysLate(today, s.end) + 1;
          return (
            <div class={`road-row is-${s.state}`}>
              <button type="button" class="plan-open" popovertarget={`phase-${x.id}`}>
                <i class="plan-dot">{s.state === "done" && <Icon name="check" />}</i>
                <span>
                  <strong>{x.name}</strong>
                  <small>
                    {shortDate(s.start)} to {shortDate(s.end)}
                  </small>
                </span>
              </button>
              <span class="track">
                <Bar seg={s} span={span} />
              </span>
              <span class="plan-price">
                {x.price_cents > 0 && <strong>{formatMoney(x.price_cents)}</strong>}
                {bill && BILLED[bill.status] && <small>{BILLED[bill.status]}</small>}
              </span>
              <span class="plan-act">
                {s.state === "done" ? (
                  <small>Done</small>
                ) : s.state === "now" ? (
                  <>
                    <small class={late ? "is-late" : undefined}>{late ? `${many(daysLate(s.end, today), "day")} late` : left === 1 ? "Last day" : `${left} days left`}</small>
                    <Step base={base} id={x.id} to="done" label="Mark done" />
                  </>
                ) : (
                  !working && x === first && <Step base={base} id={x.id} to="in_progress" label={bill?.status === "draft" ? "Start and bill" : "Start"} />
                )}
              </span>
            </div>
          );
        })}
      </div>
      <p class="sheet-foot plan-total">
        <span>
          {many(phases.length, "phase")}, {howLong(daysLate(start, addDays(plan.end, 1))).toLowerCase()}
          {hours > 0 && `, ${Math.round(hours * 10) / 10} hours at ${compactMoney(rate)} an hour`}
        </span>
        <strong>{total ? formatMoney(total) : "Not priced yet"}</strong>
      </p>
    </div>
  );
}

const Step = ({ base, id, to, label }: { base: string; id: string; to: string; label: string }) => (
  <form method="post" action={`${base}/phases/${id}/status`}>
    <button class={to === "done" ? "act" : "act act-go"} name="status" value={to} type="submit">
      {label}
    </button>
  </form>
);

const STATES = [
  ["planned", "To come"],
  ["in_progress", "Under way"],
  ["done", "Done"],
] as const;

/** One phase to change, or a new one. */
export function PhasePanel({ base, phases, start, dated, today, rate, invoice, phase: x }: PlanProps & { phase?: Phase }) {
  const id = x?.id ?? "new";
  const at = x ? phases.indexOf(x) : phases.length;
  const seg = x && roadmap(phases, start, today).segments[at];
  const bill = x && invoice(x.id);
  const others = phases.filter((y) => y !== x);
  const before = phases[at - 1];
  const from = seg?.start ?? (phases.length ? addDays(roadmap(phases, start, today).end, 1) : start);
  return (
    <Panel id={`phase-${id}`} title={x?.name ?? "Add a phase"} sub={seg && `${shortDate(seg.start)} to ${shortDate(seg.end)}, ${howLong(daysLate(seg.start, seg.end) + 1)}`}>
      <form method="post" action={`${base}/phases/${id}`} class="stack" data-phase data-rate={rate}>
        {x && (
          <fieldset class="choice" aria-label="Where it is">
            {STATES.map(([value, label]) => (
              <label>
                <input type="radio" name="status" value={value} checked={x.status === value} /> {label}
              </label>
            ))}
          </fieldset>
        )}
        {bill?.status === "draft" && x!.status === "planned" && (
          <p class="hint">
            Starting it opens invoice {bill.number} for {formatMoney(bill.amount_cents)}.
          </p>
        )}
        <label>
          Name
          <input name="name" value={x?.name ?? ""} maxlength={120} required />
        </label>
        <div class="row">
          {dated ? (
            <label>
              Finishes
              <input type="date" name="ends" value={seg?.end ?? addDays(from, 6)} min={from} required />
            </label>
          ) : (
            <label>
              Weeks
              <input type="number" name="weeks" value={String(x?.weeks ?? 1)} step="any" min="0.1" required />
            </label>
          )}
          <label>
            Order
            <select name="after">
              <option value="" selected={at === 0}>
                First
              </option>
              {others.map((y) => (
                <option value={y.id} selected={y === before}>
                  After {y.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {dated && phases.length > 1 && at < phases.length - 1 && <p class="hint">The phases after it move with it.</p>}
        <div class="row">
          <label>
            Hours
            <input type="number" name="hours" value={String(x?.hours ?? 8)} step="any" min="0" data-hours />
          </label>
          <label>
            Price ($)
            <input name="price" inputmode="decimal" value={String((x?.price_cents ?? Math.round((8 * rate) / 5000) * 5000) / 100)} data-price />
          </label>
        </div>
        {bill && bill.status !== "draft" && (
          <p class="hint phase-bill">
            <a href={`/i/${bill.token}`}>{bill.number}</a> {formatMoney(bill.amount_cents)} <Badge status={bill.status} />
          </p>
        )}
        <label>
          What happens <span class="opt">the client reads this</span>
          <textarea name="description" rows={3} maxlength={2000}>
            {x?.description ?? ""}
          </textarea>
        </label>
        <LinesField name="deliverables" label="What they get" items={lines(x?.deliverables)} add="Add a line" />
        <div class="panel-foot">
          <button class="btn" type="submit">
            {x ? "Save" : "Add the phase"}
          </button>
          {x && !bill && (
            <button class="linklike danger" type="submit" formaction={`${base}/phases/${id}/delete`} formnovalidate data-confirm={`Remove “${x.name}” from the plan?`}>
              Remove
            </button>
          )}
        </div>
      </form>
    </Panel>
  );
}
