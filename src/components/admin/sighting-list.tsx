import Image from "next/image";
import Link from "next/link";
import { formatDate } from "@/lib/records";
import { photoVariant } from "@/lib/photo-url";
import {
  adminDeleteSightings,
  adminHideSightings,
  adminShowSightings,
} from "@/server/admin-actions";
import type { AdminSightingRow } from "@/server/admin-queries";
import { Avatar } from "../avatar";
import { FlagIcon, HeartIcon, HiddenIcon } from "../icons";
import { StatusBadge } from "../status-badge";
import { SelectionBar } from "./admin-controls";
import { shortDate } from "./admin-frame";

const NOUN: [string, string] = ["sighting", "sightings"];

/**
 * Sightings as rows. With `selectable`, each row has a tick box and the ticked ones
 * can be hidden or deleted together (or shown again, with `bulk="show"`); `then` is
 * where to go afterwards.
 */
export function SightingList({
  rows,
  selectable = false,
  bulk = "hide",
  then,
}: {
  rows: AdminSightingRow[];
  selectable?: boolean;
  bulk?: "hide" | "show";
  then?: string;
}) {
  const list = (
    <ul className="divide-y divide-line border-y border-line">
      {rows.map((row) => (
        <SightingRow key={row.id} row={row} selectable={selectable} />
      ))}
    </ul>
  );
  if (!selectable) return list;
  return (
    <form action={adminDeleteSightings}>
      {then && <input type="hidden" name="then" value={then} />}
      {list}
      {/* Remounts when the rows change, so the count starts again after a delete or hide. */}
      <SelectionBar
        key={rows.map((row) => `${row.id}${row.hiddenAt ? "-hidden" : ""}`).join()}
        noun={NOUN}
        also={
          bulk === "show"
            ? { label: "Show selected again", action: adminShowSightings }
            : { label: "Hide selected", action: adminHideSightings }
        }
      />
    </form>
  );
}

function SightingRow({ row, selectable }: { row: AdminSightingRow; selectable: boolean }) {
  const name = row.commonName ?? "No name yet";
  const edit = `/admin/sightings/${row.id}`;
  return (
    <li className="flex items-start gap-3 py-3 sm:gap-4">
      {selectable && (
        <input
          type="checkbox"
          name="ids"
          value={row.id}
          aria-label={`Select ${name}, ${formatDate(row.observedOn)}`}
          className="mt-5 size-5 shrink-0 accent-primary"
        />
      )}
      <Link href={edit} className="shrink-0" tabIndex={-1} aria-hidden="true">
        <Image
          src={photoVariant(row.photoUrl, "square")}
          alt=""
          width={64}
          height={64}
          sizes="64px"
          className="size-16 rounded-photo bg-mist object-cover"
        />
      </Link>
      {/* Two lines that wrap at any width: the name and what can be done with it, then the details. */}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <Link href={edit} className="min-w-0 font-semibold break-words hover:underline">
            {name}
          </Link>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.95rem] text-soft sm:gap-x-4">
            {row.openReports > 0 && (
              <Link
                href={`${edit}#reports`}
                className="inline-flex items-center gap-1 font-medium text-alert hover:underline"
              >
                <FlagIcon className="size-4 fill-current" />
                {row.openReports} {row.openReports === 1 ? "report" : "reports"}
              </Link>
            )}
            <span className="inline-flex items-center gap-1">
              <HeartIcon className="size-4" />
              <span className="sr-only">Likes:</span>
              {row.likes}
            </span>
            <span>
              {row.comments} {row.comments === 1 ? "comment" : "comments"}
            </span>
            <Link href={edit} className="text-link">
              Edit
            </Link>
            {/* A hidden sighting's public page is only open to the person who shared it. */}
            {!row.hiddenAt && (
              <Link href={`/sightings/${row.id}`} className="text-link">
                View
              </Link>
            )}
          </div>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.95rem] text-soft">
          {row.hiddenAt && <HiddenBadge />}
          <StatusBadge status={row.status} />
          <span>
            Seen {formatDate(row.observedOn)}, {row.state}
          </span>
          {row.username ? (
            <Link
              href={`/admin/people/${row.username}`}
              className="inline-flex max-w-full min-w-0 items-center gap-1.5 text-ink hover:underline"
            >
              <Avatar name={row.displayName!} url={row.avatarUrl} size="sm" />
              <span className="truncate">{row.displayName}</span>
            </Link>
          ) : (
            <span>{row.photoCredit}, from iNaturalist</span>
          )}
          {row.source === "community" && <span>Added {shortDate(row.createdAt)}</span>}
        </div>
      </div>
    </li>
  );
}

export function HiddenBadge() {
  return (
    <span className="inline-flex items-center gap-1 font-semibold text-alert">
      <HiddenIcon className="size-4" />
      Hidden
    </span>
  );
}
