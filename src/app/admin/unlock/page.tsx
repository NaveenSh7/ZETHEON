import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { UnlockForm } from "@/components/admin/admin-controls";
import { CheckedIcon } from "@/components/icons";
import { getAdminAccess, safeAdminPath } from "@/server/admin";

export const metadata: Metadata = { title: "Open admin" };

export default function UnlockPage({ searchParams }: PageProps<"/admin/unlock">) {
  return (
    <div className="shell flex justify-center py-16 sm:py-24">
      <Suspense fallback={<div className="h-64 w-full max-w-sm" />}>
        <Unlock searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Unlock({ searchParams }: Pick<PageProps<"/admin/unlock">, "searchParams">) {
  const { next } = await searchParams;
  await connection();
  const back = safeAdminPath(Array.isArray(next) ? next[0] : next);
  const access = await getAdminAccess();
  if (!access.viewer) redirect(`/login?next=${encodeURIComponent(back)}`);
  if (!access.allowed) notFound();
  if (access.unlocked) redirect(back);

  return (
    <div className="w-full max-w-sm">
      <CheckedIcon className="size-10 text-primary" />
      <h1 className="type-wide mt-4 text-3xl">Open admin</h1>
      <p className="mt-2 mb-7 text-soft">
        You’re logged in as {access.viewer.displayName}. Enter the admin password to manage
        sightings and people. It stays open on this device for 12 hours.
      </p>
      <UnlockForm next={back} />
    </div>
  );
}
