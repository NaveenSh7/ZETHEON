import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AdminFrame, Pager, firstParam, pageNumber } from "@/components/admin/admin-frame";
import { PeopleList } from "@/components/admin/people-list";
import { requireAdmin } from "@/server/admin";
import { ADMIN_PAGE_SIZE, adminPeople } from "@/server/admin-queries";

export const metadata: Metadata = { title: "People" };

export default function AdminPeoplePage({ searchParams }: PageProps<"/admin/people">) {
  return (
    <Suspense fallback={<div className="shell h-[60dvh]" />}>
      <People searchParams={searchParams} />
    </Suspense>
  );
}

async function People({ searchParams }: Pick<PageProps<"/admin/people">, "searchParams">) {
  const params = await searchParams;
  await connection();
  const q = firstParam(params.q)?.trim().slice(0, 100) ?? "";
  const page = pageNumber(firstParam(params.page));
  const link = (next: number) => {
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    if (next > 1) query.set("page", String(next));
    return query.size > 0 ? `/admin/people?${query}` : "/admin/people";
  };
  await requireAdmin(link(page));
  const { rows, total } = await adminPeople({ q, page });

  return (
    <AdminFrame
      current="people"
      title="People"
      intro={<p>Everyone with an account, newest first. Open someone to see all they’ve shared.</p>}
    >
      <Form action="/admin/people" className="mb-6 flex flex-wrap items-end gap-3">
        <label className="min-w-0 flex-[1_1_18rem] sm:max-w-md">
          <span className="mb-1.5 block font-medium">Search</span>
          <input
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Name, username or email"
            className="field"
          />
        </label>
        <button className="button-primary">Search</button>
        {q && (
          <Link href="/admin/people" className="text-link py-3">
            Clear
          </Link>
        )}
      </Form>
      {rows.length > 0 ? (
        <PeopleList rows={rows} />
      ) : (
        <div className="border-y border-line py-10">
          <p className="text-xl font-semibold">Nobody matches</p>
          <p className="mt-1 text-soft">Try part of their name, username or email.</p>
        </div>
      )}
      <Pager
        page={page}
        total={total}
        size={ADMIN_PAGE_SIZE}
        href={link}
        noun={["person", "people"]}
      />
    </AdminFrame>
  );
}
