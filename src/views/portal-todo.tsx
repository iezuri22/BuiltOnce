import { type ClientOverview, type RequestRow, invoiceTitle, needsConfirm, needsReply, projectName } from "../lib/portal";
import type { ProjectTask } from "../lib/progress";
import { formatMoney } from "../lib/util";
import type { ProjectWaiting } from "../lib/workspace";
import { Icon, type IconName, shortDate } from "./portal-ui";

/** What's waiting on the client, the same list on the portal's home, on a project and on its to-do page. */

export interface Todo {
  projectId: string;
  /** Its kind, one and many, for a line that counts them up. */
  kind: [one: string, many: string];
  href: string;
  icon: IconName;
  title: string;
  sub: string;
  amount?: string;
  action: string;
  late?: boolean;
}

export function todoList(input: {
  org: string;
  today: string;
  waiting: ProjectWaiting[];
  tasks: (ProjectTask & { project_name: string })[];
  requests: RequestRow[];
  /** Bills, proposals and care plans, for someone who sees billing. */
  money?: Pick<ClientOverview, "invoices" | "proposals" | "plans">;
  /** Only what's in this project, without naming it on every line. */
  inside?: string;
}): Todo[] {
  const { org, today, waiting, tasks, requests, money, inside } = input;
  const named = (p: { project_name: string }) => (inside ? "" : projectName(p.project_name, org));
  const facts = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(" · ");
  const bills = (money?.invoices ?? []).map((i): Todo => {
    const late = Boolean(i.due_date && i.due_date < today);
    return {
      projectId: i.project_id,
      kind: ["invoice", "invoices"],
      href: `/i/${i.token}`,
      icon: "invoice",
      title: invoiceTitle(i),
      sub: facts(`Invoice ${i.number}`, named(i), i.due_date && `${late ? "overdue since" : "due"} ${shortDate(i.due_date)}`),
      amount: formatMoney(i.amount_cents),
      action: "Pay",
      late,
    };
  });
  const proposals = (money?.proposals ?? []).map(
    (q): Todo => ({
      projectId: q.project_id,
      kind: ["proposal", "proposals"],
      href: `/p/${q.token}`,
      icon: "proposal",
      title: `${projectName(q.project_name, org)} proposal is ready`,
      sub: facts(`Proposal ${q.number}`, q.valid_until && `valid until ${shortDate(q.valid_until)}`),
      amount: formatMoney(q.total_cents),
      action: "Review",
    }),
  );
  const plans = (money?.plans ?? []).map(
    (m): Todo => ({
      projectId: m.project_id,
      kind: ["care plan", "care plans"],
      href: `/m/${m.token}`,
      icon: "care",
      title: m.status === "past_due" ? `Update the card for your ${m.name} care plan` : `${m.name} care plan is ready`,
      sub: named(m),
      amount: `${formatMoney(m.monthly_cents)}/mo`,
      action: m.status === "past_due" ? "Update" : "Start",
      late: m.status === "past_due",
    }),
  );
  const needed = tasks.map((t): Todo => {
    const late = Boolean(t.due_on && t.due_on < today);
    return {
      projectId: t.project_id,
      kind: ["to-do", "to-dos"],
      href: `/portal/projects/${t.project_id}/todo#task-${t.id}`,
      icon: "todo",
      title: t.title,
      sub: facts(named(t), t.due_on && `${late ? "was due" : "by"} ${shortDate(t.due_on)}`),
      action: "Open",
      late,
    };
  });
  const inProjects = waiting.flatMap((w): Todo[] => {
    const page = `/portal/projects/${w.project_id}`;
    const base = { projectId: w.project_id, sub: named(w) };
    return [
      ...(w.approve ? [{ ...base, kind: ["approval", "approvals"] as [string, string], href: `${page}/requirements#approve`, icon: "proposal" as const, title: "Requirements are ready to approve", action: "Review" }] : []),
      ...(w.mockups
        ? [{ ...base, kind: ["mockup", "mockups"] as [string, string], href: `${page}/mockups`, icon: "mockup" as const, title: w.mockups === 1 ? `${w.mockup} mockup is ready` : `${w.mockups} mockups are ready`, action: "Review" }]
        : []),
      ...(w.ready
        ? [{ ...base, kind: ["feature to try", "features to try"] as [string, string], href: `${page}/requirements#features`, icon: "build" as const, title: w.ready === 1 ? "A finished feature is ready to try" : `${w.ready} finished features are ready to try`, action: "Try" }]
        : []),
      ...(w.messages
        ? [
            {
              ...base,
              kind: ["message", "messages"] as [string, string],
              href: `${page}/messages`,
              icon: "messages" as const,
              title: w.messages === 1 ? "New message from the team" : `${w.messages} new messages from the team`,
              sub: facts(named(w), w.last_message),
              action: "Read",
            },
          ]
        : []),
    ];
  });
  const replies = requests
    .filter((r) => needsReply(r) || needsConfirm(r))
    .map(
      (r): Todo => ({
        projectId: r.project_id,
        kind: ["request", "requests"],
        href: `/portal/requests/${r.id}`,
        icon: needsConfirm(r) ? "check" : "reply",
        title: r.title,
        sub: facts(needsConfirm(r) ? "Marked done" : "The team replied", named(r)),
        action: needsConfirm(r) ? "Check" : "Read",
      }),
    );
  return [...bills, ...proposals, ...plans, ...needed, ...inProjects, ...replies].filter((t) => !inside || t.projectId === inside);
}

/** "1 invoice, 2 mockups", or "1 invoice, 1 proposal and 9 more" */
export function countTodos(todos: Todo[]): string {
  const n = new Map<string, [number, Todo["kind"]]>();
  for (const t of todos) n.set(t.kind[0], [(n.get(t.kind[0])?.[0] ?? 0) + 1, t.kind]);
  const parts = [...n.values()].map(([count, [one, many]]) => ({ count, text: `${count} ${count === 1 ? one : many}` }));
  if (parts.length < 4) return parts.map((p) => p.text).join(", ");
  // The page has the whole list. This is only the start of it.
  const more = parts.slice(2).reduce((sum, p) => sum + p.count, 0);
  return `${parts[0]!.text}, ${parts[1]!.text} and ${more} more`;
}

/** The list, most pressing first. A long one opens from a link at the end, so it doesn't push everything else down. */
export function TodoRows({ todos, first = 5 }: { todos: Todo[]; first?: number }) {
  // One or two more aren't worth a click.
  if (todos.length <= first + 2) return <Rows todos={todos} />;
  return (
    <>
      <Rows todos={todos.slice(0, first)} />
      <details class="todo-more">
        <summary>Show {todos.length - first} more</summary>
        <Rows todos={todos.slice(first)} />
      </details>
    </>
  );
}

function Rows({ todos }: { todos: Todo[] }) {
  return (
    <ul class="todo-list">
      {todos.map((t) => (
        <li>
          <a href={t.href} class={t.late ? "todo todo-late" : "todo"}>
            <Icon name={t.icon} />
            <span class="todo-text">
              <strong>{t.title}</strong>
              <span>{t.sub}</span>
            </span>
            <span class="todo-amount">{t.amount}</span>
            <span class={t.icon === "invoice" ? "todo-go todo-pay" : "todo-go"}>{t.action}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
