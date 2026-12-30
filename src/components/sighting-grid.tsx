import Image from "next/image";
import Link from "next/link";
import { formatDate, plural, sightingName } from "@/lib/records";
import type { SightingSummary } from "@/server/queries";
import { CommentIcon, HeartIcon, HiddenIcon } from "./icons";
import { StatusBadge } from "./status-badge";

const ROW_HEIGHT = 15; // rem
const clampRatio = (ratio: number) => Math.min(1.9, Math.max(0.72, ratio));

/** Rows of photos at their own proportions, like prints laid out on a table. */
export function SightingGrid({
  rows,
  showObserver = true,
  eager = false,
}: {
  rows: SightingSummary[];
  showObserver?: boolean;
  /** Load the first few photos straight away. Set when the grid opens the page. */
  eager?: boolean;
}) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-8">
      {rows.map((row, index) => {
        const ratio = clampRatio(row.photoWidth / row.photoHeight);
        const observer = row.displayName ?? row.photoCredit;
        return (
          <li
            key={row.id}
            style={{
              flexGrow: ratio * 100,
              flexBasis: `${ratio * ROW_HEIGHT * 0.72}rem`,
              maxWidth: `${ratio * ROW_HEIGHT * 1.5}rem`,
            }}
          >
            <Link href={`/sightings/${row.id}`} className="group block">
              <div
                className="relative overflow-hidden rounded-photo bg-mist"
                style={{ aspectRatio: ratio }}
              >
                <Image
                  src={row.photoUrl}
                  alt={
                    sightingName(row) ? `Photo of ${sightingName(row)}` : "Unidentified sighting"
                  }
                  fill
                  loading={eager && index < 5 ? "eager" : "lazy"}
                  sizes="(min-width: 64rem) 28rem, (min-width: 40rem) 45vw, 92vw"
                  className={`object-cover ${row.hidden ? "opacity-55" : ""}`}
                />
              </div>
              <p className="mt-2 leading-snug font-semibold group-hover:underline group-hover:underline-offset-[3px]">
                {row.ownName ?? row.commonName ?? "What is this?"}
              </p>
              <p className="type-narrow text-[0.95rem] leading-snug text-soft">
                {row.ownName && (
                  <>
                    {row.commonName ?? "Species not known yet"}
                    <br />
                  </>
                )}
                {row.state}, {formatDate(row.observedOn)}
                {showObserver && (
                  <>
                    <br />
                    {observer}
                  </>
                )}
              </p>
            </Link>
            <div className="flex flex-wrap items-center gap-x-3">
              {row.hidden && <HiddenTag />}
              <StatusBadge status={row.status} />
              {row.likes > 0 && (
                <span
                  className="inline-flex items-center gap-1 text-[0.9rem] text-soft"
                  title={plural(row.likes, "like")}
                >
                  <HeartIcon className="size-4" />
                  <span className="sr-only">Likes: </span>
                  {row.likes.toLocaleString("en-IN")}
                </span>
              )}
              {row.comments > 0 && (
                <span
                  className="inline-flex items-center gap-1 text-[0.9rem] text-soft"
                  title={plural(row.comments, "comment")}
                >
                  <CommentIcon className="size-4" />
                  <span className="sr-only">Comments: </span>
                  {row.comments.toLocaleString("en-IN")}
                </span>
              )}
            </div>
          </li>
        );
      })}
      {/* Stops the last row from stretching to fill the width. */}
      <li aria-hidden="true" className="h-0 grow-[9999]" />
    </ul>
  );
}

export function GridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <ul aria-hidden="true" className="flex flex-wrap gap-x-4 gap-y-8">
      {Array.from({ length: count }, (_, index) => {
        const ratio = [1.5, 1, 1.33, 0.75][index % 4];
        return (
          <li
            key={index}
            style={{ flexGrow: ratio * 100, flexBasis: `${ratio * ROW_HEIGHT * 0.72}rem` }}
          >
            <div className="rounded-photo bg-mist" style={{ aspectRatio: ratio }} />
            <div className="mt-3 h-4 w-2/3 rounded-full bg-mist" />
          </li>
        );
      })}
    </ul>
  );
}

/** Only the person who shared a sighting sees it in a list once the team has hidden it. */
export function HiddenTag() {
  return (
    <span className="inline-flex items-center gap-1 text-[0.9rem] font-semibold text-alert">
      <HiddenIcon className="size-4" />
      Hidden by the team
    </span>
  );
}
