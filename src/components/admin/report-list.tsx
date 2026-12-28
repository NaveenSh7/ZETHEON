import Image from "next/image";
import Link from "next/link";
import { formatDate } from "@/lib/records";
import { photoVariant } from "@/lib/photo-url";
import { reportReasonLabel } from "@/lib/reports";
import {
  adminDeleteSightings,
  adminReopenReport,
  adminResolveReports,
} from "@/server/admin-actions";
import type { AdminReport, AdminSightingRow, ReportFilter } from "@/server/admin-queries";
import { Avatar } from "../avatar";
import { StatusBadge } from "../status-badge";
import { ConfirmAction, HideSighting, SubmitButton } from "./admin-controls";
import { HiddenBadge } from "./sighting-list";
import { shortDate } from "./admin-frame";

/** Each reported sighting, what people said about it, and what can be done. */
export function ReportedSightings({
  items,
  show,
  then,
}: {
  items: { sighting: AdminSightingRow; reports: AdminReport[] }[];
  show: ReportFilter;
  /** Where to come back to after deleting a sighting. */
  then: string;
}) {
  return (
    <ul className="divide-y divide-line border-y border-line">
      {items.map(({ sighting, reports }) => {
        const name = sighting.commonName ?? "No name yet";
        const edit = `/admin/sightings/${sighting.id}`;
        return (
          <li key={sighting.id} className="py-5">
            <div className="flex items-start gap-3 sm:gap-4">
              <Link href={edit} className="shrink-0" tabIndex={-1} aria-hidden="true">
                <Image
                  src={photoVariant(sighting.photoUrl, "square")}
                  alt=""
                  width={80}
                  height={80}
                  sizes="80px"
                  className="size-16 rounded-photo bg-mist object-cover sm:size-20"
                />
              </Link>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                  <h2 className="min-w-0 text-lg font-semibold break-words">
                    <Link href={edit} className="hover:underline">
                      {name}
                    </Link>
                  </h2>
                  {!sighting.hiddenAt && (
                    <Link href={`/sightings/${sighting.id}`} className="text-link text-[0.95rem]">
                      View public page
                    </Link>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.95rem] text-soft">
                  {sighting.hiddenAt && <HiddenBadge />}
                  <StatusBadge status={sighting.status} />
                  <span>
                    Seen {formatDate(sighting.observedOn)}, {sighting.state}
                  </span>
                  {sighting.username ? (
                    <Link
                      href={`/admin/people/${sighting.username}`}
                      className="inline-flex max-w-full min-w-0 items-center gap-1.5 text-ink hover:underline"
                    >
                      <Avatar name={sighting.displayName!} url={sighting.avatarUrl} size="sm" />
                      <span className="truncate">{sighting.displayName}</span>
                    </Link>
                  ) : (
                    <span>{sighting.photoCredit}, from iNaturalist</span>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-4 sm:pl-24">
              <ReportEntries reports={reports} />
              {show === "open" && (
                <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
                  <form action={adminResolveReports}>
                    <input type="hidden" name="sightingId" value={sighting.id} />
                    <SubmitButton className="button-primary">
                      {reports.length === 1 ? "Mark as dealt with" : "Mark all as dealt with"}
                    </SubmitButton>
                  </form>
                  <Link href={edit} className="button-quiet">
                    Edit sighting
                  </Link>
                  {!sighting.hiddenAt && (
                    <HideSighting
                      id={sighting.id}
                      name={sighting.commonName ?? "this sighting"}
                      then={then}
                    />
                  )}
                  <ConfirmAction
                    action={adminDeleteSightings}
                    fields={{ ids: sighting.id, then }}
                    label="Delete sighting"
                    question={`Delete ${sighting.commonName ?? "this sighting"} for good? Its reports go too. This can’t be undone.`}
                    confirm="Delete sighting"
                    keep="Keep it"
                  />
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** What each person said. Dealt-with reports say who dealt with them and can be reopened. */
export function ReportEntries({ reports }: { reports: AdminReport[] }) {
  return (
    <ul className="space-y-3">
      {reports.map((report) => {
        const done = report.resolvedAt !== null;
        return (
          <li
            key={report.id}
            className={`border-l-3 pl-3 ${done ? "border-line" : "border-alert"}`}
          >
            <p className="font-semibold">{reportReasonLabel(report.reason)}</p>
            <p className="break-words whitespace-pre-line">{report.details}</p>
            <div className="mt-0.5 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[0.95rem] text-soft">
              <span>
                {report.reporter?.username ? (
                  <>
                    By{" "}
                    <Link
                      href={`/admin/people/${report.reporter.username}`}
                      className="hover:underline"
                    >
                      {report.reporter.displayName}
                    </Link>
                  </>
                ) : (
                  "By someone who wasn’t logged in"
                )}
                , {shortDate(report.createdAt)}
              </span>
              {report.resolvedAt && (
                <>
                  <span>
                    Dealt with
                    {report.resolver?.displayName ? ` by ${report.resolver.displayName}` : ""},{" "}
                    {shortDate(report.resolvedAt)}
                  </span>
                  <form action={adminReopenReport}>
                    <input type="hidden" name="id" value={report.id} />
                    <button className="text-link">Reopen</button>
                  </form>
                </>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
