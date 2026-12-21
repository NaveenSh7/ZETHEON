import Link from "next/link";
import { plural } from "@/lib/records";
import { isAdminEmail } from "@/server/admin";
import type { AdminPersonRow } from "@/server/admin-queries";
import { Avatar } from "../avatar";
import { shortDate } from "./admin-frame";

export function PeopleList({ rows }: { rows: AdminPersonRow[] }) {
  return (
    <ul className="divide-y divide-line border-y border-line">
      {rows.map((person) => (
        <li key={person.id} className="flex items-start gap-3 py-3 sm:gap-4">
          <Avatar name={person.displayName} url={person.avatarUrl} size="md" className="mt-0.5" />
          <div className="grid min-w-0 flex-1 gap-x-6 gap-y-1 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto] md:items-center">
            <div className="min-w-0">
              <Link
                href={`/admin/people/${person.username}`}
                className="font-semibold break-words hover:underline"
              >
                {person.displayName}
              </Link>
              {isAdminEmail(person.email) && (
                <span className="type-narrow ml-2 rounded-full border border-line px-2 py-0.5 text-[0.85rem] text-soft">
                  Admin
                </span>
              )}
              <p className="truncate text-[0.95rem] text-soft">@{person.username}</p>
            </div>
            <div className="min-w-0 text-[0.95rem] text-soft">
              <p className="truncate text-ink">{person.email}</p>
              <p>
                Joined {shortDate(person.createdAt)}, {person.google ? "Google" : "password"}
              </p>
            </div>
            <p className="text-[0.95rem] text-soft md:text-right">
              {plural(person.sightings, "sighting")}
              <br className="max-md:hidden" />
              <span className="md:hidden">, </span>
              {plural(person.comments, "comment")}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
