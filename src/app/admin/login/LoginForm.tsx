"use client";

import { useActionState } from "react";
import { login, type ActionResult } from "../actions";

export function LoginForm({ devHint }: { devHint: boolean }) {
  const [state, action, pending] = useActionState<ActionResult, FormData>(login, { ok: false });
  return (
    <form action={action} className="card space-y-4 p-7">
      <h1 className="text-lg font-semibold">Studio sign in</h1>
      <div>
        <label className="label" htmlFor="password">Password</label>
        <input id="password" name="password" type="password" required autoFocus className="input" autoComplete="current-password" />
      </div>
      {state.message && <p className="text-sm text-red-600">{state.message}</p>}
      <button className="btn-primary w-full" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
      {devHint && <p className="text-center text-xs text-ink-3">Local dev: the password is <code>builtonce</code> until ADMIN_PASSWORD is set.</p>}
    </form>
  );
}
