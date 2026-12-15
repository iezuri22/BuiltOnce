import Link from "next/link";

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="flex items-center gap-2 font-semibold tracking-tight">
      <span className="grid h-7 w-7 place-items-center rounded-lg bg-ink text-[13px] font-bold text-white">B1</span>
      <span>
        Built<span className="text-accent">Once</span>
      </span>
    </Link>
  );
}
