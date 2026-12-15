"use client";

import { useState, useTransition } from "react";
import { cls } from "@/lib/format";

type Result = { ok: boolean; message?: string } | void;

export function ActionButton({
  action,
  children,
  pending: pendingLabel,
  className,
  confirm: confirmText,
}: {
  action: () => Promise<Result>;
  children: React.ReactNode;
  pending?: string;
  className?: string;
  confirm?: string;
}) {
  const [isPending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        className={cls(className ?? "btn-ghost btn-sm")}
        disabled={isPending}
        onClick={() => {
          if (confirmText && !window.confirm(confirmText)) return;
          setMsg(null);
          start(async () => {
            const r = await action();
            if (r && r.message) setMsg({ ok: r.ok, text: r.message });
          });
        }}
      >
        {isPending ? pendingLabel ?? "Working…" : children}
      </button>
      {msg && <span className={cls("text-xs", msg.ok ? "text-ok" : "text-red-600")}>{msg.text}</span>}
    </span>
  );
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn-ghost btn-sm"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? "Copied" : label}
    </button>
  );
}
