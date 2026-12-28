import Link from "next/link";
import { connection } from "next/server";
import { Avatar } from "@/components/avatar";
import { topContributors } from "@/server/queries";

/** The people who have shared and named the most, each linking to their profile. */
export async function TopContributors() {
  await connection();
  const people = await topContributors(6);
  // Nothing to rank until someone has shared a sighting or suggested a name.
  if (people.length === 0) return null;

  return (
    <section aria-labelledby="top-contributors">
      <div className="mb-7">
        <h2 id="top-contributors" className="type-wide text-[1.7rem] sm:text-4xl">
          Top contributors
        </h2>
        <p className="mt-2 max-w-xl text-soft">
          Ranked by the sightings they’ve shared and the names they’ve suggested for other people’s.
        </p>
      </div>
      <ol role="list" className="grid grid-cols-1 gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
        {people.map((person, index) => (
          <li key={person.id} className="min-w-0 border-t border-line">
            <Link
              href={`/people/${person.username}`}
              className="group flex items-center gap-4 py-4"
            >
              <span
                aria-hidden="true"
                className="type-wide w-6 shrink-0 text-center text-2xl text-primary tabular-nums"
              >
                {index + 1}
              </span>
              <Avatar name={person.displayName} url={person.avatarUrl} size="lg" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-lg leading-snug font-semibold group-hover:underline group-hover:underline-offset-[3px]">
                  {person.displayName}
                </span>
                <span className="block truncate text-[0.95rem] text-soft">@{person.username}</span>
                <span className="mt-1.5 flex flex-wrap gap-x-3.5 gap-y-0.5 text-[0.95rem]">
                  <Count value={person.shared} one="sighting" many="sightings" />
                  <Count value={person.species} one="species" many="species" />
                  <Count value={person.helped} one="helped identify" many="helped identify" />
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Count({ value, one, many }: { value: number; one: string; many: string }) {
  return (
    <span className="text-soft">
      <span className="font-semibold text-ink">{value.toLocaleString("en-IN")}</span>{" "}
      {value === 1 ? one : many}
    </span>
  );
}

/** Keeps the page from jumping while the list loads. */
export function TopContributorsSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="mb-7 h-10 w-72 max-w-full rounded-control bg-mist" />
      <div className="grid grid-cols-1 gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="flex items-center gap-4 border-t border-line py-4">
            <span className="w-6" />
            <span className="size-16 shrink-0 rounded-full bg-mist" />
            <span className="h-12 flex-1 rounded-control bg-mist" />
          </div>
        ))}
      </div>
    </div>
  );
}
