"use client";

import { useActionState } from "react";
import { submitLead, type LeadState } from "./actions";
import { services } from "@/lib/site";
import { site } from "@/lib/site";

const budgets = ["Under $5k", "$5k – $15k", "$15k – $40k", "$40k+", "Monthly maintenance only", "Not sure yet"];
const timelines = ["As soon as possible", "Within 1–3 months", "3–6 months", "Just exploring"];

export function StartForm({ defaultService, plan }: { defaultService?: string; plan?: string }) {
  const [state, action, pending] = useActionState<LeadState, FormData>(submitLead, { ok: false });

  if (state.ok) {
    return (
      <div className="card p-10 text-center">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-accent-soft text-xl text-accent">✓</div>
        <h2 className="mt-5 text-2xl font-semibold">Thanks, it&apos;s in.</h2>
        <p className="mx-auto mt-2 max-w-md text-ink-2">
          I&apos;ll read it carefully and reply {site.responseTime} with next steps and a few times for a discovery call.
        </p>
      </div>
    );
  }

  return (
    <form action={action} className="card space-y-5 p-7">
      <input type="text" name="website" className="hidden" tabIndex={-1} autoComplete="off" aria-hidden />
      <input type="hidden" name="source" value={plan ? `maintenance-${plan}` : "website"} />
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="name">Name</label>
          <input id="name" name="name" required className="input" autoComplete="name" />
        </div>
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" name="email" type="email" required className="input" autoComplete="email" />
        </div>
        <div>
          <label className="label" htmlFor="company">Organization</label>
          <input id="company" name="company" className="input" autoComplete="organization" />
        </div>
        <div>
          <label className="label" htmlFor="phone">Phone (optional)</label>
          <input id="phone" name="phone" className="input" autoComplete="tel" />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="service">What do you need?</label>
        <select id="service" name="service" className="input" defaultValue={defaultService === "maintenance" ? "Maintenance plan" : defaultService ?? ""}>
          <option value="">Choose one</option>
          {services.map((s) => <option key={s.slug}>{s.title}</option>)}
          <option>Maintenance plan</option>
          <option>Something else</option>
        </select>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="budget">Budget</label>
          <select id="budget" name="budget" className="input" defaultValue="">
            <option value="">Choose a range</option>
            {budgets.map((b) => <option key={b}>{b}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="timeline">Timeline</label>
          <select id="timeline" name="timeline" className="input" defaultValue="">
            <option value="">Choose one</option>
            {timelines.map((b) => <option key={b}>{b}</option>)}
          </select>
        </div>
      </div>
      <div>
        <label className="label" htmlFor="message">Tell me about it</label>
        <textarea
          id="message"
          name="message"
          rows={6}
          required
          className="input"
          defaultValue={plan ? `I'm interested in the ${plan[0].toUpperCase() + plan.slice(1)} maintenance plan for ` : ""}
          placeholder="What are you trying to do, what's in the way today, and what would success look like?"
        />
      </div>
      {state.error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{state.error}</p>}
      <button className="btn-accent w-full" disabled={pending}>{pending ? "Sending…" : "Send"}</button>
      <p className="text-center text-xs text-ink-3">Prefer email? <a className="underline" href={`mailto:${site.email}`}>{site.email}</a></p>
    </form>
  );
}
