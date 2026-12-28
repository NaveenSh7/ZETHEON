import Link from "next/link";
import { adminDeleteComment } from "@/server/admin-actions";
import type { AdminCommentRow } from "@/server/admin-queries";
import { plural } from "@/lib/records";
import { Avatar } from "../avatar";
import { shortDate } from "./admin-frame";

export function CommentList({ rows }: { rows: AdminCommentRow[] }) {
  return (
    <ul className="divide-y divide-line border-y border-line">
      {rows.map((row) => (
        <li key={row.id} className="py-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.95rem]">
            <Link
              href={`/admin/people/${row.username}`}
              className="inline-flex items-center gap-1.5 font-semibold hover:underline"
            >
              <Avatar name={row.displayName} url={row.avatarUrl} size="sm" />
              {row.displayName}
            </Link>
            <span className="text-soft">
              {row.parentId ? "replied on" : "on"}{" "}
              <Link href={`/admin/sightings/${row.sightingId}`} className="text-link">
                {row.sightingName ?? "a sighting with no name yet"}
              </Link>
              , {shortDate(row.createdAt)}
            </span>
            <form action={adminDeleteComment} className="ml-auto">
              <input type="hidden" name="id" value={row.id} />
              <button className="text-link text-alert">
                {row.replies > 0
                  ? `Delete with ${plural(row.replies, "reply", "replies")}`
                  : "Delete"}
              </button>
            </form>
          </div>
          <p className="mt-1 max-w-3xl break-words whitespace-pre-line">{row.body}</p>
        </li>
      ))}
    </ul>
  );
}
