import Link from "next/link";
import Image from "next/image";
import type { PortfolioItem } from "@/lib/site";

export function WorkCard({ item }: { item: PortfolioItem }) {
  return (
    <Link href={`/work/${item.slug}`} className="card group flex flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lg">
      <div className="relative aspect-[16/10] overflow-hidden border-b border-line bg-gradient-to-br from-ink to-ink-2">
        {item.image ? (
          <Image src={item.image} alt={`${item.title} screenshot`} fill sizes="(min-width: 768px) 33vw, 100vw" className="object-cover object-top transition duration-500 group-hover:scale-[1.03]" />
        ) : (
          <div className="flex h-full items-end p-5">
            <span className="text-2xl font-semibold leading-tight text-white/90">{item.title}</span>
          </div>
        )}
      </div>
      <div className="flex flex-1 flex-col p-5">
        <span className="eyebrow">{item.category}</span>
        <h3 className="mt-1.5 text-lg font-semibold">{item.title}</h3>
        <p className="mt-1.5 text-sm text-ink-2">{item.oneLiner}</p>
      </div>
    </Link>
  );
}
