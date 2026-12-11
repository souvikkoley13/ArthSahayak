"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/check", label: "Scam check" },
  { href: "/buy", label: "Before you buy" },
] as const;

export default function Nav() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 border-b border-line/80 bg-soft/85 backdrop-blur-md">
      <div className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-2.5 text-base font-bold tracking-tight text-ink"
        >
          <span
            aria-hidden="true"
            className="flex size-8 items-center justify-center rounded-xl bg-ink text-white shadow-[0_1px_2px_rgba(15,23,42,0.12)]"
          >
            <svg viewBox="0 0 20 20" fill="none" className="size-4">
              <path
                d="M10 2.5L4 5.2V9.8C4 13.7 6.5 17.1 10 18C13.5 17.1 16 13.7 16 9.8V5.2L10 2.5Z"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinejoin="round"
              />
              <path
                d="M8 10.2L9.4 11.6L12.3 8.7"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <span>ArthSahayak</span>
        </Link>

        <nav
          aria-label="Main"
          className="inline-flex items-center rounded-full border border-line bg-paper p-1 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
        >
          {TABS.map((tab) => {
            const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold transition ${
                  active
                    ? "bg-ink text-white shadow-[0_1px_2px_rgba(15,23,42,0.12)]"
                    : "text-mute hover:text-ink"
                }`}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
