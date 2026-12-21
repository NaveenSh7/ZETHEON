import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LogInForm } from "@/components/forms/account-forms";
import { GoogleButton, GoogleProblem } from "@/components/forms/google-button";
import { PageTitle } from "@/components/page-title";
import { ADD_SIGHTING, safeNextPath } from "@/lib/paths";
import { getViewer } from "@/server/auth";
import { isGoogleEnabled } from "@/server/google";

export const metadata: Metadata = { title: "Log in" };

export default function LogInPage({ searchParams }: PageProps<"/login">) {
  return (
    <div className="mx-auto w-full max-w-md px-4 pb-20">
      <PageTitle title="Log in" />
      <Suspense fallback={<div className="h-72" />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Content({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const { next: wanted, error } = await searchParams;
  const next = safeNextPath(wanted);
  if (await getViewer()) redirect(next);
  return (
    <>
      {next === ADD_SIGHTING && (
        <p className="mb-6 rounded-control bg-tint px-4 py-3">
          Your photo is waiting on this device. You can add it to the map as soon as you’re in.
        </p>
      )}
      <GoogleProblem error={error} />
      {/* While it's being set up, the button shows so it can be tried. */}
      {(isGoogleEnabled() || process.env.NODE_ENV === "development") && (
        <GoogleButton next={next} />
      )}
      <LogInForm next={next} />
    </>
  );
}
