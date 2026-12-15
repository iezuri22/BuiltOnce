"use client";

import { useActionState, useState } from "react";
import { generateContentAction, type ActionResult } from "../../actions";

export function Generator({ kinds, ideas }: { kinds: Record<string, string>; ideas: { kind: string; topic: string }[] }) {
  const [state, action, pending] = useActionState<ActionResult, FormData>(generateContentAction, { ok: false });
  const [kind, setKind] = useState("linkedin");
  const [topic, setTopic] = useState("");
  return (
    <form action={action} className="card space-y-4 p-6">
      <h2 className="text-lg font-semibold">✦ Write something</h2>
      <div className="grid gap-3 sm:grid-cols-[200px_1fr]">
        <select name="kind" value={kind} onChange={(e) => setKind(e.target.value)} className="input">
          {Object.entries(kinds).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input name="topic" value={topic} onChange={(e) => setTopic(e.target.value)} required placeholder="Topic or angle, e.g. How War Room turns meetings into tasks" className="input" />
      </div>
      <input name="audience" placeholder="Audience (optional), e.g. home care agency owners in Illinois" className="input" />
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-accent btn-sm" disabled={pending}>{pending ? "Writing…" : "Write draft"}</button>
        {state.message && <span className={`text-sm ${state.ok ? "text-ok" : "text-red-600"}`}>{state.message}</span>}
      </div>
      <div>
        <p className="label">Ideas</p>
        <div className="flex flex-wrap gap-2">
          {ideas.map((i) => (
            <button key={i.topic} type="button" onClick={() => { setKind(i.kind); setTopic(i.topic); }} className="pill hover:border-ink-3">
              {kinds[i.kind]}: {i.topic}
            </button>
          ))}
        </div>
      </div>
    </form>
  );
}
