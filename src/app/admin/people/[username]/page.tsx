import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ConfirmAction } from "@/components/admin/admin-controls";
import {
  AdminFrame,
  Pager,
  firstParam,
  pageNumber,
  shortDate,
} from "@/components/admin/admin-frame";
import { CommentList } from "@/components/admin/comment-list";
import { SightingList } from "@/components/admin/sighting-list";
import { Avatar } from "@/components/avatar";
import { plural } from "@/lib/records";
import { isAdminEmail, requireAdmin } from "@/server/admin";
import {
  adminClearProfile,
  adminDeletePerson,
  adminLogOutEverywhere,
} from "@/server/admin-actions";
import {
  ADMIN_PAGE_SIZE,
  adminComments,
  adminPerson,
  adminSightings,
} from "@/server/admin-queries";

export const metadata: Metadata = { title: "Person" };

const COMMENTS_SHOWN = 10;

export default function AdminPersonPage({
  params,
  searchParams,
}: PageProps<"/admin/people/[username]">) {
  return (
    <Suspense fallback={<div className="shell h-[60dvh]" />}>
      <Person params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Person({
  params,
  searchParams,
}: Pick<PageProps<"/admin/people/[username]">, "params" | "searchParams">) {
  const [{ username }, query] = await Promise.all([params, searchParams]);
  await connection();
  const page = pageNumber(firstParam(query.page));
  const base = `/admin/people/${encodeURIComponent(username)}`;
  const here = page > 1 ? `${base}?page=${page}` : base;
  const admin = await requireAdmin(here);
  const person = await adminPerson(username);
  if (!person) notFound();
  const [sightings, comments] = await Promise.all([
    adminSightings({ source: "all", username: person.username, page }),
    adminComments({ username: person.username, limit: COMMENTS_SHOWN }),
  ]);
  const self = person.id === admin.id;

  return (
    <AdminFrame current="people" title={person.displayName}>
      <div className="grid items-start gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 gap-5">
          <Avatar name={person.displayName} url={person.avatarUrl} size="lg" square />
          <div className="min-w-0 space-y-1">
            <p>
              <Link className="text-link" href={`/people/${person.username}`}>
                @{person.username}
              </Link>
              {isAdminEmail(person.email) && (
                <span className="type-narrow ml-2 rounded-full border border-line px-2 py-0.5 text-[0.85rem] text-soft">
                  Admin
                </span>
              )}
            </p>
            <p className="break-all">{person.email}</p>
            <p className="text-soft">
              Joined {shortDate(person.createdAt)}. Logs in with{" "}
              {person.google ? "Google" : "a password"}.{" "}
              {person.devices > 0
                ? `Logged in on ${plural(person.devices, "device")}.`
                : "Not logged in anywhere."}
            </p>
            <p className="text-soft">
              {person.showEmail
                ? "Shows their email on their profile."
                : "Keeps their email private."}{" "}
              {person.hideLocations && "Keeps all their locations private."}
            </p>
            {person.bio && (
              <blockquote className="mt-3 border-l-4 border-line pl-3 break-words whitespace-pre-line">
                {person.bio}
              </blockquote>
            )}
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
          <Count value={person.sightings} label="sightings" />
          <Count value={person.suggestions} label="names suggested" />
          <Count value={person.comments} label="comments" />
          <Count value={person.likesGiven} label="likes given" />
        </dl>
      </div>

      <section className="mt-10 rounded-control border border-line bg-raised p-5 sm:p-7">
        <h2 className="type-wide text-2xl">Manage</h2>
        {self ? (
          <p className="mt-2 text-soft">
            This is you. Change your own profile in{" "}
            <Link className="text-link" href={`/people/${person.username}?tab=settings`}>
              your settings
            </Link>
            .
          </p>
        ) : (
          <ul className="mt-4 space-y-4">
            {person.avatarUrl && (
              <Action note="For a photo that shouldn’t be there. They can add another.">
                <SimpleAction action={adminClearProfile} userId={person.id} part="avatar">
                  Remove profile photo
                </SimpleAction>
              </Action>
            )}
            {person.bio && (
              <Action note="For an intro that shouldn’t be there. They can write another.">
                <SimpleAction action={adminClearProfile} userId={person.id} part="bio">
                  Remove intro
                </SimpleAction>
              </Action>
            )}
            {person.devices > 0 && (
              <Action note="For a lost phone or a shared computer. They can log in again.">
                <SimpleAction action={adminLogOutEverywhere} userId={person.id}>
                  Log out on all devices
                </SimpleAction>
              </Action>
            )}
            <Action note="Deletes the account and everything they shared. This can’t be undone.">
              <ConfirmAction
                action={adminDeletePerson}
                fields={{ userId: person.id }}
                label="Delete account"
                question={
                  <>
                    Delete {person.displayName}’s account, with{" "}
                    {plural(person.sightings, "sighting")}, {plural(person.comments, "comment")} and{" "}
                    {plural(person.suggestions, "suggested name")}?
                  </>
                }
                confirm="Delete account"
                keep="Keep it"
              />
            </Action>
          </ul>
        )}
      </section>

      <section className="mt-12">
        <h2 className="type-wide mb-4 text-2xl">Sightings</h2>
        {sightings.rows.length > 0 ? (
          <>
            <SightingList rows={sightings.rows} selectable then={here} />
            <Pager
              page={page}
              total={sightings.total}
              size={ADMIN_PAGE_SIZE}
              href={(next) => (next > 1 ? `${base}?page=${next}` : base)}
              noun={["sighting", "sightings"]}
            />
          </>
        ) : (
          <p className="text-soft">{person.displayName} hasn’t shared a sighting.</p>
        )}
      </section>

      <section className="mt-12">
        <div className="mb-4 flex items-baseline justify-between gap-4">
          <h2 className="type-wide text-2xl">Comments</h2>
          {comments.total > COMMENTS_SHOWN && (
            <Link className="text-link" href={`/admin/comments?user=${person.username}`}>
              All {comments.total.toLocaleString("en-IN")}
            </Link>
          )}
        </div>
        {comments.rows.length > 0 ? (
          <CommentList rows={comments.rows} />
        ) : (
          <p className="text-soft">{person.displayName} hasn’t commented.</p>
        )}
      </section>
    </AdminFrame>
  );
}

function Count({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex min-w-0 flex-col-reverse justify-end rounded-control border border-line bg-raised px-3 py-3">
      <dt className="text-[0.95rem] leading-snug text-soft">{label}</dt>
      <dd className="type-wide text-2xl">{value.toLocaleString("en-IN")}</dd>
    </div>
  );
}

function Action({ note, children }: { note: string; children: ReactNode }) {
  return (
    <li>
      {children}
      <p className="text-[0.95rem] text-soft">{note}</p>
    </li>
  );
}

function SimpleAction({
  action,
  userId,
  part,
  children,
}: {
  action: (formData: FormData) => Promise<void>;
  userId: string;
  part?: string;
  children: ReactNode;
}) {
  return (
    <form action={action}>
      <input type="hidden" name="userId" value={userId} />
      {part && <input type="hidden" name="part" value={part} />}
      <button className="text-link">{children}</button>
    </form>
  );
}
