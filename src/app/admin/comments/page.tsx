import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AdminFrame, Pager, firstParam, pageNumber } from "@/components/admin/admin-frame";
import { CommentList } from "@/components/admin/comment-list";
import { requireAdmin } from "@/server/admin";
import { ADMIN_PAGE_SIZE, adminComments } from "@/server/admin-queries";

export const metadata: Metadata = { title: "Comments" };

export default function AdminCommentsPage({ searchParams }: PageProps<"/admin/comments">) {
  return (
    <Suspense fallback={<div className="shell h-[60dvh]" />}>
      <Comments searchParams={searchParams} />
    </Suspense>
  );
}

async function Comments({ searchParams }: Pick<PageProps<"/admin/comments">, "searchParams">) {
  const params = await searchParams;
  await connection();
  const q = firstParam(params.q)?.trim().slice(0, 100) ?? "";
  const user = firstParam(params.user)?.toLowerCase();
  const page = pageNumber(firstParam(params.page));
  const link = (next: number) => {
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    if (user) query.set("user", user);
    if (next > 1) query.set("page", String(next));
    return query.size > 0 ? `/admin/comments?${query}` : "/admin/comments";
  };
  await requireAdmin(link(page));
  const { rows, total } = await adminComments({ q, username: user, page });

  return (
    <AdminFrame
      current="comments"
      title="Comments"
      intro={<p>Every comment on Zetheon, newest first. Delete any that break the rules.</p>}
    >
      <Form action="/admin/comments" className="mb-6 flex flex-wrap items-end gap-3">
        {user && <input type="hidden" name="user" value={user} />}
        <label className="min-w-0 flex-[1_1_18rem] sm:max-w-md">
          <span className="mb-1.5 block font-medium">Search</span>
          <input
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Words in the comment, or a person"
            className="field"
          />
        </label>
        <button className="button-primary">Search</button>
        {(q || user) && (
          <Link href="/admin/comments" className="text-link py-3">
            Clear
          </Link>
        )}
      </Form>
      {user && (
        <p className="mb-4">
          Only comments by{" "}
          <Link className="text-link" href={`/admin/people/${user}`}>
            @{user}
          </Link>
          .
        </p>
      )}
      {rows.length > 0 ? (
        <CommentList rows={rows} />
      ) : (
        <div className="border-y border-line py-10">
          <p className="text-xl font-semibold">No comments match</p>
          <p className="mt-1 text-soft">
            {q || user ? "Try other words, or clear the search." : "Nobody has commented yet."}
          </p>
        </div>
      )}
      <Pager
        page={page}
        total={total}
        size={ADMIN_PAGE_SIZE}
        href={link}
        noun={["comment", "comments"]}
      />
    </AdminFrame>
  );
}
