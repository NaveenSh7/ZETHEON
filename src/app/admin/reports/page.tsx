import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { AdminFrame, Pager, firstParam, pageNumber } from "@/components/admin/admin-frame";
import { ReportedSightings } from "@/components/admin/report-list";
import { FilterLink } from "@/components/filter-link";
import { requireAdmin } from "@/server/admin";
import { adminReports, type ReportFilter } from "@/server/admin-queries";

export const metadata: Metadata = { title: "Reports" };

const PAGE_SIZE = 20;

export default function AdminReportsPage({ searchParams }: PageProps<"/admin/reports">) {
  return (
    <Suspense fallback={<div className="shell h-[60dvh]" />}>
      <Reports searchParams={searchParams} />
    </Suspense>
  );
}

async function Reports({ searchParams }: Pick<PageProps<"/admin/reports">, "searchParams">) {
  const params = await searchParams;
  await connection();
  const show: ReportFilter = firstParam(params.show) === "done" ? "done" : "open";
  const page = pageNumber(firstParam(params.page));
  const link = (next: number, filter: ReportFilter = show) => {
    const query = new URLSearchParams();
    if (filter === "done") query.set("show", "done");
    if (next > 1) query.set("page", String(next));
    return query.size > 0 ? `/admin/reports?${query}` : "/admin/reports";
  };
  const here = link(page);
  await requireAdmin(here);
  const { items, total } = await adminReports({ show, page, limit: PAGE_SIZE });

  return (
    <AdminFrame
      current="reports"
      title="Reports"
      intro={
        <p>
          Sightings people think something is wrong with. If they’re right, edit or delete the
          sighting. Then mark the report as dealt with.
        </p>
      }
    >
      <nav aria-label="Show" className="mb-6 flex flex-wrap gap-2">
        <FilterLink href={link(1, "open")} active={show === "open"}>
          Open
        </FilterLink>
        <FilterLink href={link(1, "done")} active={show === "done"}>
          Dealt with
        </FilterLink>
      </nav>

      {items.length > 0 ? (
        <>
          <ReportedSightings items={items} show={show} then={here} />
          <Pager
            page={page}
            total={total}
            size={PAGE_SIZE}
            href={(next) => link(next)}
            noun={["reported sighting", "reported sightings"]}
          />
        </>
      ) : show === "open" ? (
        <p className="text-soft">
          No open reports. When someone reports a sighting, it shows up here.
        </p>
      ) : (
        <p className="text-soft">No reports have been dealt with yet.</p>
      )}
    </AdminFrame>
  );
}
