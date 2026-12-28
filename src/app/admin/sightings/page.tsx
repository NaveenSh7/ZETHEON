import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AdminFrame, Pager, firstParam, pageNumber } from "@/components/admin/admin-frame";
import { SightingList } from "@/components/admin/sighting-list";
import { STATUS, type SightingStatus } from "@/lib/records";
import { requireAdmin } from "@/server/admin";
import {
  ADMIN_PAGE_SIZE,
  adminSightings,
  type SourceFilter,
  type VisibilityFilter,
} from "@/server/admin-queries";

export const metadata: Metadata = { title: "Sightings" };

const SOURCES: [SourceFilter, string][] = [
  ["community", "Shared on Zetheon"],
  ["inaturalist", "Open records"],
  ["all", "Everything"],
];

const STATUSES = Object.keys(STATUS) as SightingStatus[];

const VISIBILITY: [VisibilityFilter, string][] = [
  ["shown", "Shown on the site"],
  ["hidden", "Hidden"],
];

export default function AdminSightingsPage({ searchParams }: PageProps<"/admin/sightings">) {
  return (
    <Suspense fallback={<div className="shell h-[60dvh]" />}>
      <Sightings searchParams={searchParams} />
    </Suspense>
  );
}

async function Sightings({ searchParams }: Pick<PageProps<"/admin/sightings">, "searchParams">) {
  const params = await searchParams;
  await connection();
  const q = firstParam(params.q)?.trim().slice(0, 100) ?? "";
  const source = SOURCES.find(([id]) => id === firstParam(params.source))?.[0] ?? "community";
  const rawStatus = firstParam(params.status);
  const status =
    rawStatus === "waiting" || STATUSES.includes(rawStatus as SightingStatus)
      ? (rawStatus as SightingStatus | "waiting")
      : undefined;
  const user = firstParam(params.user)?.toLowerCase();
  const visibility = VISIBILITY.find(([id]) => id === firstParam(params.visibility))?.[0];
  const page = pageNumber(firstParam(params.page));

  const link = (change: { page?: number }) => {
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    if (source !== "community") query.set("source", source);
    if (status) query.set("status", status);
    if (visibility) query.set("visibility", visibility);
    if (user) query.set("user", user);
    if (change.page && change.page > 1) query.set("page", String(change.page));
    return query.size > 0 ? `/admin/sightings?${query}` : "/admin/sightings";
  };
  await requireAdmin(link({ page }));

  const { rows, total } = await adminSightings({
    q,
    source,
    status,
    visibility,
    username: user,
    page,
  });
  const filtered = Boolean(q || status || visibility || user || source !== "community");

  return (
    <AdminFrame
      current="sightings"
      title="Sightings"
      intro={
        <p>
          Search, edit, hide or delete any sighting. Hidden ones stay in the database but are off
          the site. Tick several to hide or delete them together.
        </p>
      }
    >
      <Form action="/admin/sightings" className="mb-6 flex flex-wrap items-end gap-3">
        {user && <input type="hidden" name="user" value={user} />}
        <label className="min-w-0 flex-[1_1_16rem]">
          <span className="mb-1.5 block font-medium">Search</span>
          <input
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Species, person, state or notes"
            className="field"
          />
        </label>
        <label className="flex-[1_1_11rem]">
          <span className="mb-1.5 block font-medium">From</span>
          <select name="source" defaultValue={source} className="field">
            {SOURCES.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex-[1_1_11rem]">
          <span className="mb-1.5 block font-medium">Name status</span>
          <select name="status" defaultValue={status ?? ""} className="field">
            <option value="">Any</option>
            <option value="waiting">Waiting for a name</option>
            {STATUSES.map((id) => (
              <option key={id} value={id}>
                {STATUS[id].label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex-[1_1_11rem]">
          <span className="mb-1.5 block font-medium">Shown or hidden</span>
          <select name="visibility" defaultValue={visibility ?? ""} className="field">
            <option value="">Either</option>
            {VISIBILITY.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button className="button-primary">Search</button>
        {filtered && (
          <Link href="/admin/sightings" className="text-link py-3">
            Clear
          </Link>
        )}
      </Form>

      {user && (
        <p className="mb-4">
          Only sightings by{" "}
          <Link className="text-link" href={`/admin/people/${user}`}>
            @{user}
          </Link>
          .
        </p>
      )}

      {rows.length > 0 ? (
        <SightingList rows={rows} selectable bulk={visibility === "hidden" ? "show" : "hide"} />
      ) : (
        <div className="border-y border-line py-10">
          <p className="text-xl font-semibold">No sightings match</p>
          <p className="mt-1 text-soft">
            {filtered
              ? "Try fewer words, or clear the filters."
              : "Nobody has shared a sighting yet."}
          </p>
        </div>
      )}
      <Pager
        page={page}
        total={total}
        size={ADMIN_PAGE_SIZE}
        href={(next) => link({ page: next })}
        noun={["sighting", "sightings"]}
      />
    </AdminFrame>
  );
}
