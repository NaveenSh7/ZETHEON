import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { AdminFrame } from "@/components/admin/admin-frame";
import { CommentList } from "@/components/admin/comment-list";
import { PeopleList } from "@/components/admin/people-list";
import { SightingList } from "@/components/admin/sighting-list";
import { FlagIcon } from "@/components/icons";
import { requireAdmin } from "@/server/admin";
import { adminComments, adminPeople, adminSightings, adminTotals } from "@/server/admin-queries";

export const metadata: Metadata = { title: { absolute: "Admin | Zetheon" } };

export default function AdminPage() {
  return (
    <Suspense fallback={<div className="shell h-[60dvh]" />}>
      <Overview />
    </Suspense>
  );
}

async function Overview() {
  await connection();
  const admin = await requireAdmin("/admin");
  const [totals, sightings, people, comments] = await Promise.all([
    adminTotals(),
    adminSightings({ source: "community", limit: 6 }),
    adminPeople({ limit: 6 }),
    adminComments({ limit: 5 }),
  ]);
  const week = (count: number) =>
    count > 0 ? `${count.toLocaleString("en-IN")} this week` : "None this week";

  return (
    <AdminFrame
      current="overview"
      title="Overview"
      intro={<p>Hello {admin.displayName}. Here’s what’s happening on Zetheon.</p>}
    >
      {totals.openReports > 0 && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-control bg-alert-pale px-4 py-3 sm:px-5">
          <p className="flex items-center gap-2.5 font-medium text-alert">
            <FlagIcon className="size-5 shrink-0 fill-current" />
            {totals.openReports === 1
              ? "Someone has reported a sighting."
              : totals.reportedSightings === 1
                ? `${totals.openReports} people have reported a sighting.`
                : `${totals.openReports} reports on ${totals.reportedSightings} sightings are waiting.`}
          </p>
          <Link href="/admin/reports" className="button-quiet bg-raised">
            Look at reports
          </Link>
        </div>
      )}
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 xl:grid-cols-6">
        <Tile
          value={totals.people}
          label="people"
          note={week(totals.newPeople)}
          href="/admin/people"
        />
        <Tile
          value={totals.sharedSightings}
          label="sightings shared"
          note={week(totals.newSightings)}
          href="/admin/sightings"
        />
        <Tile
          value={totals.waiting}
          label="waiting for a name"
          note="Not agreed yet"
          href="/admin/sightings?status=waiting"
        />
        <Tile
          value={totals.comments}
          label="comments"
          note={week(totals.newComments)}
          href="/admin/comments"
        />
        <Tile value={totals.likes} label="likes" note="On all sightings" />
        <Tile
          value={totals.open}
          label="open records"
          note="From iNaturalist"
          href="/admin/sightings?source=inaturalist"
        />
      </dl>
      {totals.hidden > 0 && (
        <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-soft">
          {totals.hidden === 1
            ? "1 sighting is hidden: kept in the database, but off the site."
            : `${totals.hidden.toLocaleString("en-IN")} sightings are hidden: kept in the database, but off the site.`}
          <Link href="/admin/sightings?source=all&visibility=hidden" className="text-link">
            See hidden sightings
          </Link>
        </p>
      )}

      <div className="mt-12 grid gap-x-12 gap-y-12 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Section
          title="Newest sightings"
          more={{ href: "/admin/sightings", label: "All sightings" }}
        >
          {sightings.rows.length > 0 ? (
            <SightingList rows={sightings.rows} />
          ) : (
            <p className="text-soft">Nobody has shared a sighting yet.</p>
          )}
        </Section>
        <div className="space-y-12">
          <Section title="Newest people" more={{ href: "/admin/people", label: "Everyone" }}>
            <PeopleList rows={people.rows} />
          </Section>
          <Section
            title="Latest comments"
            more={{ href: "/admin/comments", label: "All comments" }}
          >
            {comments.rows.length > 0 ? (
              <CommentList rows={comments.rows} />
            ) : (
              <p className="text-soft">Nobody has commented yet.</p>
            )}
          </Section>
        </div>
      </div>
    </AdminFrame>
  );
}

function Tile({
  value,
  label,
  note,
  href,
}: {
  value: number;
  label: string;
  note: string;
  href?: string;
}) {
  return (
    <div className="relative flex min-w-0 flex-col rounded-control border border-line bg-raised p-4 has-[a:hover]:border-ink">
      <dt className="order-2 text-[0.95rem] leading-snug">
        {href ? (
          // Stretched over the whole box, so the box is the link.
          <Link href={href} className="after:absolute after:inset-0 hover:underline">
            {label}
          </Link>
        ) : (
          label
        )}
      </dt>
      <dd className="type-wide order-1 text-3xl">{value.toLocaleString("en-IN")}</dd>
      <dd className="order-3 mt-1 text-[0.85rem] text-soft">{note}</dd>
    </div>
  );
}

function Section({
  title,
  more,
  children,
}: {
  title: string;
  more: { href: string; label: string };
  children: ReactNode;
}) {
  return (
    <section className="min-w-0">
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2 className="type-wide text-2xl">{title}</h2>
        <Link href={more.href} className="text-link">
          {more.label}
        </Link>
      </div>
      {children}
    </section>
  );
}
