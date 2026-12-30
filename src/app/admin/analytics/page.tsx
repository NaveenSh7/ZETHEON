import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { AdminFrame, firstParam } from "@/components/admin/admin-frame";
import { AnalyticsCleanup } from "@/components/admin/analytics-cleanup";
import { DayChart } from "@/components/admin/day-chart";
import { ShareList } from "@/components/admin/share-list";
import { Tile } from "@/components/admin/tile";
import { FilterLink } from "@/components/filter-link";
import {
  KEEP_DAYS,
  OUTCOMES,
  PERIODS,
  formatBytes,
  parsePeriod,
  percent,
  shortDate,
} from "@/lib/analytics";
import { formatDate, plural, todayInIndia } from "@/lib/records";
import { requireAdmin } from "@/server/admin";
import { analyticsReport, storageReport, type StorageReport } from "@/server/analytics";

export const metadata: Metadata = { title: "Analytics" };

export default function AdminAnalyticsPage({ searchParams }: PageProps<"/admin/analytics">) {
  return (
    <Suspense fallback={<div className="shell h-[60dvh]" />}>
      <Analytics searchParams={searchParams} />
    </Suspense>
  );
}

const linkFor = (days: number) =>
  days === 30 ? "/admin/analytics" : `/admin/analytics?days=${days}`;

async function Analytics({ searchParams }: Pick<PageProps<"/admin/analytics">, "searchParams">) {
  const params = await searchParams;
  await connection();
  const period = parsePeriod(firstParam(params.days));
  await requireAdmin(linkFor(period));
  const today = todayInIndia();
  const [report, storage] = await Promise.all([analyticsReport(period, today), storageReport()]);
  const { totals } = report;
  const now = report.days.at(-1)!;

  return (
    <AdminFrame
      current="analytics"
      title="Analytics"
      intro={
        <p>
          Visits are counted without cookies, and nothing here says who anyone is. Visits by admins,
          and by search engines and other bots, aren’t counted.
        </p>
      }
    >
      <nav aria-label="Time" className="mb-6 flex flex-wrap gap-2">
        {PERIODS.map((days) => (
          <FilterLink key={days} href={linkFor(days)} active={days === period}>
            Last {days} days
          </FilterLink>
        ))}
      </nav>

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 xl:grid-cols-6">
        <Tile
          value={totals.visitors}
          label="visitors"
          note={`${now.visitors.toLocaleString("en-IN")} today`}
        />
        <Tile
          value={totals.views}
          label="pages seen"
          note={`${now.views.toLocaleString("en-IN")} today`}
        />
        <Tile
          value={totals.identifications}
          label="photos identified"
          note={`${now.identifications.toLocaleString("en-IN")} today`}
        />
        <Tile
          value={totals.identifiedLoggedOut}
          label="identified without logging in"
          note={`${percent(totals.identifiedLoggedOut, totals.identifications)} of photos identified`}
        />
        <Tile
          value={totals.sightingsShared}
          label="sightings shared"
          note="On Zetheon"
          href="/admin/sightings"
        />
        <Tile
          value={totals.newPeople}
          label="people joined"
          note="New accounts"
          href="/admin/people"
        />
      </dl>
      <p className="mt-3 max-w-3xl text-[0.95rem] text-soft">
        Visitors are counted once a day each, so someone who comes on three days counts three times.
        {report.countingSince === null
          ? " Nothing has been counted yet."
          : report.countingSince > report.first &&
            ` Counting started on ${formatDate(report.countingSince)}.`}
      </p>

      <div className="mt-12 grid gap-x-12 gap-y-12 lg:grid-cols-2">
        <DayChart
          title="Visitors each day"
          days={report.days}
          today={today}
          value={(day) => day.visitors}
          tip={(day) =>
            `${plural(day.visitors, "visitor")}, ${plural(day.views, "page")} seen${day.day === today ? " so far" : ""}`
          }
          table={{
            headings: ["Visitors", "Pages seen"],
            cells: (day) => [day.visitors, day.views],
          }}
        />
        <DayChart
          title="Photos identified each day"
          days={report.days}
          today={today}
          value={(day) => day.identifications}
          tip={(day) =>
            `${plural(day.identifications, "photo")}, ${day.identifiedLoggedOut.toLocaleString("en-IN")} without logging in`
          }
          table={{
            headings: ["Photos", "Not logged in"],
            cells: (day) => [day.identifications, day.identifiedLoggedOut],
          }}
        />
      </div>

      {report.detailsDeleted && (
        <p className="mt-12 max-w-3xl rounded-control bg-tint p-4">
          {report.detailsSince
            ? `The lists below go back to ${formatDate(report.detailsSince)}: details from before then were deleted.`
            : "The details for this time were deleted, so the lists below are empty."}{" "}
          The numbers and charts above still cover the whole time.
        </p>
      )}

      <div className="mt-12 grid gap-x-12 gap-y-12 md:grid-cols-2 xl:grid-cols-3">
        <Breakdown title="Who identified photos">
          <ShareList rows={report.loggedIn} empty="No photos identified in this time." />
        </Breakdown>
        <Breakdown title="What the AI answered">
          <ShareList
            rows={report.outcomes.map(({ key, count }) => ({ label: OUTCOMES[key], count }))}
            empty="No photos identified in this time."
          />
        </Breakdown>
        <Breakdown title="How photos were given">
          <div className="space-y-6">
            <ShareList rows={report.camera} empty="No photos identified in this time." />
            {report.camera.some((row) => row.count > 0) && (
              <ShareList rows={report.boxed} empty="" />
            )}
          </div>
        </Breakdown>
        <Breakdown
          title="Where visitors came from"
          note="Apps such as WhatsApp often don’t say, so those visits count as typed or bookmarked."
        >
          <ShareList rows={report.sources} empty="No visits in this time." rest="Other sites" />
        </Breakdown>
        <Breakdown title="Phones and computers" note="Visitors on each, counted once a day.">
          <ShareList rows={report.devices} empty="No visits in this time." />
        </Breakdown>
        <Breakdown title="Pages people looked at" note="Pages seen, grouped by kind.">
          <ShareList rows={report.pages} empty="No visits in this time." limit={10} />
        </Breakdown>
        <Breakdown title="Most looked-at species">
          {report.species.length > 0 ? (
            <ol className="space-y-2">
              {report.species.map((row) => (
                <li key={row.slug} className="flex items-baseline justify-between gap-3">
                  <Link href={`/species/${row.slug}`} className="text-link min-w-0">
                    {row.name}
                  </Link>
                  <span className="shrink-0 tabular-nums">{plural(row.count, "view")}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-soft">No species pages seen in this time.</p>
          )}
        </Breakdown>
      </div>

      <DiskSpace storage={storage} />
    </AdminFrame>
  );
}

function Breakdown({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <section className="min-w-0">
      <h2 className="type-wide text-xl">{title}</h2>
      {note && <p className="mt-1 text-[0.95rem] text-soft">{note}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function DiskSpace({ storage }: { storage: StorageReport }) {
  const { disk } = storage;
  const used = disk ? disk.total - disk.free : 0;
  return (
    <section
      aria-labelledby="disk-space"
      className="mt-16 grid gap-x-12 gap-y-8 rounded-control border border-line bg-raised p-5 sm:p-7 lg:grid-cols-2"
    >
      <div>
        <h2 id="disk-space" className="type-wide text-2xl">
          Data and disk space
        </h2>
        {disk && (
          <div className="mt-4">
            <p className="text-lg">
              <span className="font-semibold">{formatBytes(disk.free)}</span> free of{" "}
              {formatBytes(disk.total)}
            </p>
            <div className="mt-2 h-2.5 rounded-full bg-mist">
              <div
                className="h-2.5 rounded-full bg-primary"
                style={{ width: `${(used / disk.total) * 100}%` }}
              />
            </div>
          </div>
        )}
        <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
          <dt className="text-soft">Photos</dt>
          <dd>{formatBytes(storage.photos)}</dd>
          {storage.database !== null && (
            <>
              <dt className="text-soft">Database</dt>
              <dd>{formatBytes(storage.database)}</dd>
            </>
          )}
          {storage.analytics !== null && (
            <>
              <dt className="text-soft">Analytics</dt>
              <dd>{formatBytes(storage.analytics)} of the database</dd>
            </>
          )}
          <dt className="text-soft">Details kept</dt>
          <dd>
            {storage.detailsSince
              ? `${plural(storage.views, "page")} seen and ${plural(storage.identifications, "photo")} identified, since ${shortDate(storage.detailsSince)}`
              : "None"}
          </dd>
          <dt className="text-soft">Daily totals</dt>
          <dd>
            {storage.totalsSince
              ? `${plural(storage.totalDays, "day")}, since ${shortDate(storage.totalsSince)}`
              : "None yet"}
          </dd>
        </dl>
        <p className="mt-6 max-w-xl text-[0.95rem] text-soft">
          Details are deleted by themselves after {KEEP_DAYS} days. The daily totals stay, so the
          charts still go back. They’re tiny: a year of them takes less than 50 KB. Photos are the
          only thing likely to fill the disk.
        </p>
      </div>
      <div>
        <h3 className="type-wide mb-4 text-xl">Make room</h3>
        <AnalyticsCleanup />
      </div>
    </section>
  );
}
