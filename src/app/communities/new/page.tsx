import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CommunityForm } from "@/components/communities/community-form";
import { PageTitle } from "@/components/page-title";
import { getViewer } from "@/server/auth";
import { createCommunity } from "@/server/community-actions";

export const metadata: Metadata = { title: "Start a community" };

export default function NewCommunityPage() {
  return (
    <div className="shell pb-20">
      <PageTitle title="Start a community">
        <p>You can change any of this later.</p>
      </PageTitle>
      <Suspense fallback={<div className="h-96" />}>
        <LoggedIn />
      </Suspense>
    </div>
  );
}

async function LoggedIn() {
  if (!(await getViewer())) redirect("/login?next=/communities/new");
  return <CommunityForm action={createCommunity} />;
}
