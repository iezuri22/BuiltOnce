"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cls } from "@/lib/format";

const items = [
  { href: "/admin", label: "Dashboard", icon: "◧" },
  { href: "/admin/leads", label: "Leads", icon: "✉" },
  { href: "/admin/clients", label: "Clients", icon: "☺" },
  { href: "/admin/projects", label: "Projects", icon: "▤" },
  { href: "/admin/billing", label: "Billing", icon: "$" },
  { href: "/admin/marketing", label: "Marketing", icon: "✦" },
  { href: "/admin/settings", label: "Setup", icon: "⚙" },
];

export function AdminNav({ newLeads }: { newLeads: number }) {
  const path = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto lg:flex-col">
      {items.map((i) => {
        const active = i.href === "/admin" ? path === "/admin" : path.startsWith(i.href);
        return (
          <Link
            key={i.href}
            href={i.href}
            className={cls(
              "flex shrink-0 items-center gap-3 rounded-xl px-3 py-2 text-sm",
              active ? "bg-ink text-white" : "text-ink-2 hover:bg-white",
            )}
          >
            <span className="w-4 text-center opacity-70">{i.icon}</span>
            {i.label}
            {i.href === "/admin/leads" && newLeads > 0 && (
              <span className="ml-auto rounded-full bg-accent px-1.5 text-[11px] font-semibold text-white">{newLeads}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
