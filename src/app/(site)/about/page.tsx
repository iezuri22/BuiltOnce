import type { Metadata } from "next";
import Link from "next/link";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  title: "About",
  description: "Ifeanyi Ezurike is a technical implementation consultant and builder in Chicago, and founder of VitalTouch Health Network.",
};

const creds = [
  "Seven years in CRM and enterprise systems",
  "Salesforce Certified Administrator",
  "CAPM (Certified Associate in Project Management)",
  "BS Industrial Engineering, University of Illinois at Chicago",
  "Technology Chair, NFBPA Chicago",
  "Founder and CEO, VitalTouch Health Network",
];

export default function AboutPage() {
  return (
    <div className="container-x py-20">
      <div className="grid gap-14 lg:grid-cols-[1.5fr_1fr]">
        <div>
          <p className="eyebrow">About</p>
          <h1 className="h-display mt-2">I build the working version instead of describing it.</h1>
          <div className="mt-8 space-y-5 text-lg leading-relaxed text-ink-2">
            <p>
              I&apos;m {site.owner}, a technical implementation consultant in Chicago. I work where business needs meet technology: I learn how an organization really operates, design the system around it, and see it through to adoption.
            </p>
            <p>
              That has meant leading a CRM rollout across 15 departments and 2,000+ users for a large public agency, and building the full operations platform for VitalTouch Health Network, the licensed Illinois home care agency I founded in 2024.
            </p>
            <p>
              I use AI every day, to build faster and inside the products I ship. I write the requirements and architecture, direct AI coding agents to build them, and personally review and test every screen. In the product, a person always stays in control.
            </p>
            <p>
              Outside of work you&apos;ll find me running, on a tennis court, planning another trip to Mexico City, or working through a Mandarin lesson.
            </p>
          </div>
          <div className="mt-10 flex flex-wrap gap-3">
            <Link href="/start" className="btn-accent">Work with me</Link>
            <a href={site.linkedin} className="btn-ghost">LinkedIn</a>
          </div>
        </div>
        <aside className="card h-fit p-7">
          <p className="label">Background</p>
          <ul className="space-y-3 text-sm">
            {creds.map((c) => (
              <li key={c} className="flex gap-2"><span className="text-accent">●</span>{c}</li>
            ))}
          </ul>
        </aside>
      </div>
    </div>
  );
}
