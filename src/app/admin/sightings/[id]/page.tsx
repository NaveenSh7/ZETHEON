import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ConfirmAction, HideSighting, SubmitButton } from "@/components/admin/admin-controls";
import { AdminFrame, shortDate } from "@/components/admin/admin-frame";
import { ReportEntries } from "@/components/admin/report-list";
import { HiddenBadge } from "@/components/admin/sighting-list";
import { SightingEditor } from "@/components/admin/sighting-editor";
import { Avatar } from "@/components/avatar";
import { HiddenIcon } from "@/components/icons";
import { StatusBadge } from "@/components/status-badge";
import { resolveConsensus } from "@/lib/consensus";
import { SURE } from "@/lib/identify";
import { STATUS, describeEvidence, formatDate, plural, todayInIndia } from "@/lib/records";
import { requireAdmin } from "@/server/admin";
import {
  adminDeleteComment,
  adminDeleteSightings,
  adminRemoveSuggestion,
  adminResolveReports,
  adminShowSightings,
} from "@/server/admin-actions";
import { adminSighting, type AdminSighting } from "@/server/admin-queries";
import { toPickerOption } from "@/server/queries";

export const metadata: Metadata = { title: "Edit sighting" };

export default function AdminSightingPage({ params }: PageProps<"/admin/sightings/[id]">) {
  return (
    <Suspense fallback={<div className="shell h-[60dvh]" />}>
      <EditSighting params={params} />
    </Suspense>
  );
}

async function EditSighting({ params }: Pick<PageProps<"/admin/sightings/[id]">, "params">) {
  const { id } = await params;
  await connection();
  await requireAdmin(`/admin/sightings/${encodeURIComponent(id)}`);
  const found = await adminSighting(id);
  if (!found) notFound();
  const { sighting, suggestions, discussion, ai, reports } = found;
  const openReports = reports.filter((report) => report.resolvedAt === null);
  const doneReports = reports.filter((report) => report.resolvedAt !== null);
  const community = sighting.source === "community";
  const name = found.commonName ?? "No name yet";
  const hidden = sighting.hiddenAt !== null;

  return (
    <AdminFrame
      current="sightings"
      title={name}
      intro={
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {hidden && <HiddenBadge />}
          <StatusBadge status={sighting.status} />
          <span>
            Seen {formatDate(sighting.observedOn)} in {sighting.state}
          </span>
          {!hidden && (
            <Link href={`/sightings/${sighting.id}`} className="text-link">
              View public page
            </Link>
          )}
        </div>
      }
    >
      {sighting.hiddenAt && (
        <section
          aria-labelledby="hidden"
          className="mb-10 max-w-3xl rounded-control bg-alert-pale p-4 sm:p-5"
        >
          <h2 id="hidden" className="type-wide flex items-center gap-2.5 text-2xl">
            <HiddenIcon className="size-6 shrink-0 text-alert" />
            Hidden from the site
          </h2>
          <p className="mt-2">
            Hidden{found.hiddenBy?.displayName ? ` by ${found.hiddenBy.displayName}` : ""} on{" "}
            {shortDate(sighting.hiddenAt)}. It’s still in the database, but{" "}
            {community
              ? "only the person who shared it and the team can see it."
              : "only the team can see it."}
          </p>
          {sighting.hiddenReason && (
            <p className="mt-2">
              <span className="font-medium">Reason given:</span> {sighting.hiddenReason}
            </p>
          )}
          <form action={adminShowSightings} className="mt-4">
            <input type="hidden" name="ids" value={sighting.id} />
            <SubmitButton className="button-primary">Show it on the site again</SubmitButton>
          </form>
        </section>
      )}

      {reports.length > 0 && (
        <section
          aria-labelledby="reports"
          className={`mb-10 max-w-3xl rounded-control p-4 sm:p-5 ${openReports.length > 0 ? "bg-alert-pale" : "border border-line"}`}
        >
          <h2 id="reports" className="type-wide text-2xl">
            {openReports.length > 0
              ? plural(openReports.length, "open report")
              : "Reports dealt with"}
          </h2>
          {openReports.length > 0 && (
            <>
              <p className="mt-1 mb-4 text-soft">
                If they’re right, fix, hide or delete the sighting, then mark{" "}
                {openReports.length === 1 ? "it" : "them"} as dealt with. Hiding it does that for
                you.
              </p>
              <ReportEntries reports={openReports} />
              <form action={adminResolveReports} className="mt-4">
                <input type="hidden" name="sightingId" value={sighting.id} />
                <SubmitButton className="button-primary">
                  {openReports.length === 1 ? "Mark as dealt with" : "Mark all as dealt with"}
                </SubmitButton>
              </form>
            </>
          )}
          {doneReports.length > 0 &&
            (openReports.length > 0 ? (
              <details className="mt-5">
                <summary className="cursor-pointer font-medium">
                  {plural(doneReports.length, "earlier report")}, dealt with
                </summary>
                <div className="mt-3">
                  <ReportEntries reports={doneReports} />
                </div>
              </details>
            ) : (
              <div className="mt-3">
                <ReportEntries reports={doneReports} />
              </div>
            ))}
        </section>
      )}

      <div className="grid items-start gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="min-w-0 space-y-6">
          <div className="overflow-hidden rounded-control bg-deeper">
            <Image
              src={sighting.photoUrl}
              alt={found.commonName ? `Photo of ${found.commonName}` : "Photo with no name yet"}
              width={sighting.photoWidth}
              height={sighting.photoHeight}
              sizes="(min-width: 64rem) 40vw, 100vw"
              preload
              className="mx-auto max-h-[28rem] w-auto object-contain"
            />
          </div>
          <Facts found={found} />
        </div>

        <section className="min-w-0 rounded-control border border-line bg-raised p-5 sm:p-7">
          <h2 className="type-wide mb-5 text-2xl">Edit</h2>
          <SightingEditor
            id={sighting.id}
            community={community}
            checked={sighting.status === "checked"}
            name={
              found.speciesSlug
                ? toPickerOption({
                    slug: found.speciesSlug,
                    commonName: found.commonName!,
                    scientificName: found.scientificName!,
                  })
                : null
            }
            peoplesChoice={peoplesChoice(found)}
            ownName={sighting.ownName ?? ""}
            observedOn={sighting.observedOn}
            today={todayInIndia()}
            notes={sighting.notes ?? ""}
            location={
              community && sighting.exactLat !== null && sighting.exactLng !== null
                ? { lat: sighting.exactLat, lng: sighting.exactLng }
                : null
            }
            hideLocation={sighting.hideLocation}
          />
        </section>
      </div>

      {community && (
        <div className="mt-14 grid gap-x-12 gap-y-12 lg:grid-cols-2">
          <section className="min-w-0">
            <h2 className="type-wide text-2xl">
              {suggestions.length === 0
                ? "No suggested names"
                : plural(suggestions.length, "suggested name")}
            </h2>
            {ai.length > 0 && (
              <p className="mt-2 text-soft">
                The AI considered{" "}
                {ai.map((guess) => `${guess.name} (${Math.round(guess.chance * 100)}%)`).join(", ")}
                .
              </p>
            )}
            {suggestions.length === 0 && (
              <p className="mt-1 text-soft">Nobody has suggested what this is.</p>
            )}
            {suggestions.length > 0 && (
              <ul className="mt-4 divide-y divide-line border-y border-line">
                {suggestions.map((row) => (
                  <li key={row.id} className="flex flex-wrap items-start gap-x-4 gap-y-1 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{row.commonName}</p>
                      {row.reason && <p className="break-words">{row.reason}</p>}
                      <p className="text-[0.95rem] text-soft">
                        By{" "}
                        <Link className="hover:underline" href={`/admin/people/${row.username}`}>
                          {row.displayName}
                        </Link>
                        {row.userId === sighting.userId && ", who shared it"},{" "}
                        {shortDate(row.createdAt)}
                      </p>
                    </div>
                    <form action={adminRemoveSuggestion}>
                      <input type="hidden" name="id" value={row.id} />
                      <button className="text-link text-alert">Remove</button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="min-w-0">
            <h2 className="type-wide text-2xl">
              {discussion.length === 0 ? "No comments" : plural(discussion.length, "comment")}
            </h2>
            {discussion.length === 0 && (
              <p className="mt-1 text-soft">Nobody has commented on this.</p>
            )}
            {discussion.length > 0 && (
              <ul className="mt-4 divide-y divide-line border-y border-line">
                {discussion
                  .filter((row) => !row.parentId)
                  .flatMap((row) => [
                    row,
                    ...discussion.filter((other) => other.parentId === row.id),
                  ])
                  .map((row) => {
                    const replies = discussion.filter((other) => other.parentId === row.id).length;
                    return (
                      <li key={row.id} className={`py-3 ${row.parentId ? "pl-8" : ""}`}>
                        <div className="flex flex-wrap items-center gap-x-3 text-[0.95rem]">
                          <Link
                            className="inline-flex items-center gap-1.5 font-semibold hover:underline"
                            href={`/admin/people/${row.username}`}
                          >
                            <Avatar name={row.displayName} url={row.avatarUrl} size="sm" />
                            {row.displayName}
                          </Link>
                          <span className="text-soft">
                            {row.parentId ? "replied " : ""}
                            {shortDate(row.createdAt)}
                          </span>
                          <form action={adminDeleteComment} className="ml-auto">
                            <input type="hidden" name="id" value={row.id} />
                            <button className="text-link text-alert">
                              {replies > 0
                                ? `Delete with ${plural(replies, "reply", "replies")}`
                                : "Delete"}
                            </button>
                          </form>
                        </div>
                        <p className="mt-1 break-words whitespace-pre-line">{row.body}</p>
                      </li>
                    );
                  })}
              </ul>
            )}
          </section>
        </div>
      )}

      {!hidden && (
        <section className="mt-14 max-w-2xl border-t border-line pt-8">
          <h2 className="type-wide text-2xl">Hide</h2>
          <p className="mt-1 mb-4 text-soft">
            Takes it off the site without deleting anything. You can show it again at any time.
          </p>
          <HideSighting id={sighting.id} name={found.commonName ?? "this sighting"} />
        </section>
      )}

      <section className="mt-14 max-w-2xl border-t border-line pt-8">
        <h2 className="type-wide text-2xl">Delete</h2>
        <p className="mt-1 mb-4 text-soft">
          {community
            ? "Removes the sighting, its photo, suggested names, comments, likes and reports."
            : "Removes this open record from Zetheon. It stays on iNaturalist."}
        </p>
        <ConfirmAction
          action={adminDeleteSightings}
          fields={{ ids: sighting.id, then: "/admin/sightings" }}
          label="Delete this sighting"
          question={`Delete ${found.commonName ?? "this sighting"} for good? This can’t be undone.`}
          confirm="Delete sighting"
          keep="Keep it"
        />
      </section>
    </AdminFrame>
  );
}

function Facts({ found }: { found: AdminSighting }) {
  const { sighting, owner } = found;
  const evidence =
    sighting.placeEvidence && sighting.dateEvidence
      ? describeEvidence(sighting.placeEvidence, sighting.dateEvidence)
      : null;
  const rows: [string, ReactNode][] = [
    [
      "Shared by",
      owner ? (
        <>
          <Link
            href={`/admin/people/${owner.username}`}
            className="inline-flex max-w-full items-center gap-1.5 font-medium hover:underline"
          >
            <Avatar name={owner.displayName!} url={owner.avatarUrl} size="sm" />
            <span className="min-w-0 break-words">{owner.displayName}</span>
          </Link>
          <span className="block break-all text-soft">{owner.email}</span>
        </>
      ) : (
        <>
          {sighting.photoCredit}, on{" "}
          <a className="text-link" href={sighting.sourceUrl ?? "https://www.inaturalist.org"}>
            iNaturalist
          </a>
        </>
      ),
    ],
    ["Added", shortDate(sighting.createdAt)],
    ["How it’s known", evidence ? `${evidence.label}. ${evidence.meaning}` : "From iNaturalist"],
    [
      "On the public map",
      sighting.approximate
        ? sighting.hideLocation
          ? "Approximate, because the person who shared it asked"
          : "Approximate, to protect the species"
        : "The exact spot",
    ],
    ["Likes", found.likes.toLocaleString("en-IN")],
  ];
  return (
    <dl className="grid gap-y-3 border-t border-line pt-5 sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-x-6">
      {/* Label above value on phones, side by side from tablets up. */}
      {rows.map(([label, value]) => (
        <div key={label} className="min-w-0 sm:contents">
          <dt className="text-soft">{label}</dt>
          <dd className="min-w-0">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** What the name would be if it were left to people's suggestions. */
function peoplesChoice({ sighting, suggestions, ai }: AdminSighting) {
  const best = sighting.aiSuggestions?.[0];
  const result = resolveConsensus(
    suggestions.map((row) => ({ userId: row.userId, speciesId: row.speciesId, sensitive: false })),
    sighting.userId,
    best && best.chance >= SURE ? { speciesId: best.speciesId, sensitive: false } : null,
  );
  if (result.speciesId === null) return `That would leave it with no name for now.`;
  const name =
    suggestions.find((row) => row.speciesId === result.speciesId)?.commonName ??
    ai.find((guess) => guess.id === result.speciesId)?.name ??
    "a species";
  return `That would make it ${name} (${STATUS[result.status].label.toLowerCase()}).`;
}
