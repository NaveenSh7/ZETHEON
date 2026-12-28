import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ConfirmAction } from "@/components/admin/admin-controls";
import {
  AdminFrame,
  Pager,
  firstParam,
  pageNumber,
  shortDate,
} from "@/components/admin/admin-frame";
import { PrivateTag } from "@/components/communities/community-parts";
import { plural } from "@/lib/records";
import { requireAdmin } from "@/server/admin";
import { adminDeleteCommunity } from "@/server/admin-actions";
import { ADMIN_PAGE_SIZE, adminCommunities } from "@/server/admin-queries";

export const metadata: Metadata = { title: "Communities" };

export default function AdminCommunitiesPage({ searchParams }: PageProps<"/admin/communities">) {
  return (
    <Suspense fallback={<div className="shell h-[60dvh]" />}>
      <Communities searchParams={searchParams} />
    </Suspense>
  );
}

async function Communities({
  searchParams,
}: Pick<PageProps<"/admin/communities">, "searchParams">) {
  const params = await searchParams;
  await connection();
  const q = firstParam(params.q)?.trim().slice(0, 100) ?? "";
  const page = pageNumber(firstParam(params.page));
  const link = (next: number) => {
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    if (next > 1) query.set("page", String(next));
    return query.size > 0 ? `/admin/communities?${query}` : "/admin/communities";
  };
  await requireAdmin(link(page));
  const { rows, total } = await adminCommunities({ q, page });

  return (
    <AdminFrame
      current="communities"
      title="Communities"
      intro={
        <p>
          Every community, private ones too, newest first. Their creators can hide posts. Delete a
          community that breaks the rules.
        </p>
      }
    >
      <Form action="/admin/communities" className="mb-6 flex flex-wrap items-end gap-3">
        <label className="min-w-0 flex-[1_1_18rem] sm:max-w-md">
          <span className="mb-1.5 block font-medium">Search</span>
          <input
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Name, about, or who started it"
            className="field"
          />
        </label>
        <button className="button-primary">Search</button>
        {q && (
          <Link href="/admin/communities" className="text-link py-3">
            Clear
          </Link>
        )}
      </Form>

      {rows.length > 0 ? (
        <ul className="divide-y divide-line border-y border-line">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-start gap-x-6 gap-y-2 py-4">
              <div className="min-w-0 flex-[1_1_20rem]">
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Link
                    href={`/communities/${row.slug}`}
                    className="text-lg font-semibold break-words hover:underline"
                  >
                    {row.name}
                  </Link>
                  {row.private && <PrivateTag />}
                </p>
                {row.about && <p className="mt-0.5 break-words text-soft">{row.about}</p>}
                <p className="mt-1 text-[0.95rem] text-soft">
                  Started by{" "}
                  {row.owner?.username ? (
                    <Link href={`/admin/people/${row.owner.username}`} className="text-link">
                      {row.owner.displayName}
                    </Link>
                  ) : (
                    "a deleted account"
                  )}{" "}
                  on {shortDate(row.createdAt)}. {plural(row.members, "member")},{" "}
                  {plural(row.posts, "post")}.
                </p>
              </div>
              <ConfirmAction
                action={adminDeleteCommunity}
                fields={{ id: row.id }}
                label="Delete"
                question={
                  <>
                    Delete {row.name}? Its {plural(row.posts, "post")} and their comments are
                    deleted too. This can’t be undone.
                  </>
                }
                confirm="Delete community"
              />
            </li>
          ))}
        </ul>
      ) : (
        <div className="border-y border-line py-10">
          <p className="text-xl font-semibold">No communities match</p>
          <p className="mt-1 text-soft">
            {q ? "Try other words, or clear the search." : "Nobody has started one yet."}
          </p>
        </div>
      )}
      <Pager
        page={page}
        total={total}
        size={ADMIN_PAGE_SIZE}
        href={link}
        noun={["community", "communities"]}
      />
    </AdminFrame>
  );
}
