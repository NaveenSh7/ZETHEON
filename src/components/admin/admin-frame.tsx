import Link from "next/link";
import type { ReactNode } from "react";
import { lockAdminPages } from "@/server/admin-actions";
import { openReportCount } from "@/server/admin-queries";
import { CheckedIcon } from "../icons";

const TABS = [
  { id: "overview", href: "/admin", label: "Overview" },
  { id: "analytics", href: "/admin/analytics", label: "Analytics" },
  { id: "reports", href: "/admin/reports", label: "Reports" },
  { id: "sightings", href: "/admin/sightings", label: "Sightings" },
  { id: "people", href: "/admin/people", label: "People" },
  { id: "comments", href: "/admin/comments", label: "Comments" },
  { id: "communities", href: "/admin/communities", label: "Communities" },
] as const;

export type AdminTab = (typeof TABS)[number]["id"];

/** Tabs, the page title and a lock button, around every admin page. */
export async function AdminFrame({
  current,
  title,
  intro,
  children,
}: {
  current: AdminTab;
  title: ReactNode;
  intro?: ReactNode;
  children: ReactNode;
}) {
  const open = await openReportCount();
  return (
    <div className="shell pb-20">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b border-line pt-6">
        <div className="flex min-w-0 items-end gap-4">
          <p className="type-narrow hidden items-center gap-1.5 pb-3 font-semibold text-soft sm:flex">
            <CheckedIcon className="size-5" />
            Admin
          </p>
          <nav aria-label="Admin" className="-mb-px flex overflow-x-auto">
            {TABS.map((tab) => {
              const count = tab.id === "reports" ? open : 0;
              return (
                <Link
                  key={tab.id}
                  href={tab.href}
                  aria-current={tab.id === current ? "page" : undefined}
                  aria-label={count > 0 ? `${tab.label}, ${count} open` : undefined}
                  className={`border-b-3 px-3 py-3 font-semibold whitespace-nowrap sm:px-4 ${tab.id === current ? "border-primary text-ink" : "border-transparent text-soft hover:text-ink"}`}
                >
                  {tab.label}
                  {count > 0 && (
                    <span className="ml-1.5 inline-block min-w-6 rounded-full bg-alert px-1.5 py-0.5 text-center text-[0.8rem] leading-none text-on-alert tabular-nums">
                      {count}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>
        <form action={lockAdminPages} className="pb-3">
          <button className="text-link text-[0.95rem]">Lock admin</button>
        </form>
      </div>
      <header className="pt-8 pb-6">
        <h1 className="type-wide text-3xl break-words sm:text-4xl">{title}</h1>
        {intro && <div className="mt-2 max-w-2xl text-soft">{intro}</div>}
      </header>
      {children}
    </div>
  );
}

/** "Page 2 of 9", with links either side. */
export function Pager({
  page,
  total,
  size,
  href,
  noun,
}: {
  page: number;
  total: number;
  size: number;
  href: (page: number) => string;
  noun: [string, string];
}) {
  const pages = Math.max(1, Math.ceil(total / size));
  return (
    <nav aria-label="Pages" className="mt-8 flex flex-wrap items-center gap-4">
      {page > 1 && (
        <Link href={href(page - 1)} className="button-quiet">
          Previous
        </Link>
      )}
      <span className="text-soft tabular-nums">
        {pages > 1 && `Page ${page} of ${pages}, `}
        {total.toLocaleString("en-IN")} {total === 1 ? noun[0] : noun[1]}
      </span>
      {page < pages && (
        <Link href={href(page + 1)} className="button-quiet">
          Next
        </Link>
      )}
    </nav>
  );
}

/** "21 Dec 2026", in Indian time. */
export function shortDate(date: Date) {
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

/** Reads ?page= safely. */
export function pageNumber(value: unknown) {
  return Math.min(10_000, Math.max(1, Math.floor(Number(value)) || 1));
}

export function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}
