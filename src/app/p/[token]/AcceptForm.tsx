"use client";

import { useActionState } from "react";
import { acceptProposal, type AcceptState } from "./actions";

export function AcceptForm({ token, total }: { token: string; total: string }) {
  const [state, action, pending] = useActionState<AcceptState, FormData>(acceptProposal.bind(null, token), { ok: false });
  if (state.ok) return <p className="rounded-xl bg-green-50 p-4 text-sm text-green-800">Accepted. Thank you! You can pay the first phase below.</p>;
  return (
    <form action={action} className="space-y-3">
      <div>
        <label className="label" htmlFor="name">Your full name</label>
        <input id="name" name="name" required className="input" autoComplete="name" />
      </div>
      <label className="flex items-start gap-2 text-sm text-ink-2">
        <input type="checkbox" name="agree" className="mt-1" required />
        I accept this proposal ({total}) and the terms above, and I&apos;m authorized to do so for my organization.
      </label>
      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      <button className="btn-accent w-full" disabled={pending}>{pending ? "Accepting…" : "Accept proposal"}</button>
    </form>
  );
}
