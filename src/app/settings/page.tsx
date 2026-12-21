import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getViewer } from "@/server/auth";

/** Settings live on each person's own profile. */
export default function SettingsPage() {
  return (
    <Suspense>
      <ToProfile />
    </Suspense>
  );
}

async function ToProfile() {
  await connection();
  const viewer = await getViewer();
  redirect(viewer ? `/people/${viewer.username}?tab=settings` : "/login?next=/settings");
  return null;
}
