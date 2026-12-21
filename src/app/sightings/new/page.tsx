import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AddSighting } from "@/components/forms/add-sighting";
import { PageTitle } from "@/components/page-title";
import { ADD_SIGHTING } from "@/lib/paths";
import { todayInIndia } from "@/lib/records";
import { getViewer } from "@/server/auth";
import { getOwnSettings } from "@/server/queries";

export const metadata: Metadata = { title: "Add your sighting" };

export default function NewSightingPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-20 sm:px-6">
      <PageTitle title="Add your sighting">
        <p>Check what we have, then put it on the map.</p>
      </PageTitle>
      <Suspense fallback={<div className="h-dvh" />}>
        <Content />
      </Suspense>
    </div>
  );
}

async function Content() {
  const viewer = await getViewer();
  if (!viewer) redirect(`/login?next=${ADD_SIGHTING}`);
  await connection();
  const settings = await getOwnSettings(viewer.id);
  return (
    <AddSighting
      key={viewer.id}
      today={todayInIndia()}
      alwaysPrivate={Boolean(settings?.hideLocations)}
    />
  );
}
