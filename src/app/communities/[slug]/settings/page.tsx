import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { CommunityForm } from "@/components/communities/community-form";
import { PageTitle } from "@/components/page-title";
import { getViewer } from "@/server/auth";
import { getCommunity } from "@/server/communities";
import { updateCommunity } from "@/server/community-actions";

export const metadata: Metadata = { title: "Community settings", robots: { index: false } };

export default function CommunitySettingsPage({
  params,
}: PageProps<"/communities/[slug]/settings">) {
  return (
    <Suspense fallback={<div className="shell h-[60dvh]" />}>
      <Settings params={params} />
    </Suspense>
  );
}

async function Settings({ params }: Pick<PageProps<"/communities/[slug]/settings">, "params">) {
  const { slug } = await params;
  await connection();
  const viewer = await getViewer();
  const path = `/communities/${slug}`;
  if (!viewer) redirect(`/login?next=${encodeURIComponent(`${path}/settings`)}`);
  const community = await getCommunity(slug, viewer.id);
  // Only its creator can change it.
  if (!community || community.ownerId !== viewer.id) notFound();

  return (
    <div className="shell pb-20">
      <p className="pt-8">
        <Link href={path} className="text-link">
          Back to {community.name}
        </Link>
      </p>
      <PageTitle title="Community settings" />
      <CommunityForm
        action={updateCommunity}
        community={{
          id: community.id,
          name: community.name,
          about: community.about,
          rules: community.rules,
          private: community.private,
        }}
      />
      <p className="mt-10 max-w-2xl border-t border-line pt-6 text-soft">
        To hide a post, open it and choose Hide post. Hidden posts aren’t deleted: you and the
        person who wrote it can still see them, and you can show them again.
      </p>
    </div>
  );
}
