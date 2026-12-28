import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense, cache } from "react";
import { Avatar } from "@/components/avatar";
import { PrivacySwitches } from "@/components/profile/privacy-switches";
import { ProfileForm } from "@/components/profile/profile-form";
import { GridSkeleton, SightingGrid } from "@/components/sighting-grid";
import { ThemePicker } from "@/components/theme-picker";
import { logOut } from "@/server/actions";
import { getViewer } from "@/server/auth";
import { getOwnSettings, getProfile } from "@/server/queries";

const loadProfile = cache(getProfile);

export async function generateMetadata({
  params,
}: PageProps<"/people/[username]">): Promise<Metadata> {
  const profile = await loadProfile((await params).username, null);
  return { title: profile?.user.displayName ?? "Person not found" };
}

export default function PersonPage({ params, searchParams }: PageProps<"/people/[username]">) {
  return (
    <div className="shell pt-10 pb-20 sm:pt-14">
      <Suspense
        fallback={
          <div className="pt-40">
            <GridSkeleton />
          </div>
        }
      >
        <Profile params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Profile({
  params,
  searchParams,
}: Pick<PageProps<"/people/[username]">, "params" | "searchParams">) {
  const [{ username }, { tab }] = await Promise.all([params, searchParams]);
  await connection();
  const viewer = await getViewer();
  const profile = await loadProfile(username, viewer?.id ?? null);
  if (!profile) notFound();
  const { user, rows, speciesSeen, helped } = profile;
  // The count is what everyone sees. Hidden ones are only listed for their owner.
  const shared = rows.filter((row) => !row.hidden).length;
  const own = viewer?.id === user.id;
  const settings = own && tab === "settings" ? await getOwnSettings(user.id) : null;
  const base = `/people/${user.username}`;

  return (
    <>
      {/* Square photo on the left. Beside it, the name lines up with the top of the photo and
          the number boxes with its bottom. The intro runs underneath, across the full width. */}
      <section className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-5 sm:gap-x-6 sm:gap-y-3 lg:gap-x-8">
        <Avatar
          name={user.displayName}
          url={user.avatarUrl}
          size="xl"
          square
          className="self-start sm:row-span-2"
        />
        <div className="min-w-0 self-center sm:self-start">
          <h1
            className={`type-wide leading-[1.08] break-words hyphens-auto ${
              // Long names get a smaller size, so they stay on one line beside the photo.
              [...user.displayName].length > 18
                ? "text-[clamp(1.375rem,4vw,2.25rem)]"
                : "text-[clamp(1.5rem,5.5vw,3rem)]"
            }`}
          >
            {user.displayName}
          </h1>
          <p className="mt-2 text-soft">
            @{user.username}, member since{" "}
            {user.createdAt.toLocaleDateString("en-IN", {
              month: "long",
              year: "numeric",
              timeZone: "Asia/Kolkata",
            })}
          </p>
        </div>
        <dl className="col-span-2 grid max-w-xl grid-cols-3 gap-2 self-end sm:col-span-1 sm:col-start-2 lg:gap-3">
          <Stat value={shared} label={shared === 1 ? "sighting" : "sightings"} />
          <Stat value={speciesSeen} label="species" />
          <Stat value={helped} label="helped identify" />
        </dl>
        <div className="col-span-2 max-w-2xl min-w-0 empty:hidden sm:mt-3">
          {user.bio && <p className="text-lg whitespace-pre-line">{user.bio}</p>}
          {user.email && (
            <p className={user.bio ? "mt-3" : ""}>
              <a className="text-link break-all" href={`mailto:${user.email}`}>
                {user.email}
              </a>
            </p>
          )}
          {own && !user.bio && tab !== "settings" && (
            <p className={user.email ? "mt-3" : ""}>
              <Link href={`${base}?tab=settings`} className="text-link">
                {user.avatarUrl ? "Add a short intro" : "Add a photo and a short intro"}
              </Link>
            </p>
          )}
        </div>
      </section>

      <nav aria-label="Profile" className="mt-10 flex gap-1 border-b border-line">
        <Tab href={base} current={!settings}>
          Sightings
        </Tab>
        {own && (
          <Tab href={`${base}?tab=settings`} current={Boolean(settings)}>
            Settings
          </Tab>
        )}
      </nav>

      {settings ? (
        // One column on phones and tablets; two on laptops and wider.
        <div className="mt-8 grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
          <Box title="Profile" detail="This is what everyone sees at the top of this page.">
            <ProfileForm displayName={user.displayName} bio={user.bio} avatarUrl={user.avatarUrl} />
          </Box>
          <div className="grid min-w-0 gap-6">
            <Box title="Privacy">
              <PrivacySwitches
                email={settings.email}
                showEmail={settings.showEmail}
                hideLocations={settings.hideLocations}
              />
            </Box>
            <section className="min-w-0 rounded-control border border-line bg-raised p-5 sm:p-7">
              <ThemePicker />
            </section>
            <Box title="Account">
              <p>
                You log in with <span className="font-medium break-all">{settings.email}</span>
                {settings.google ? ", or with Google." : "."}
              </p>
              <form action={logOut} className="mt-4">
                <button className="button-quiet">Log out</button>
              </form>
            </Box>
          </div>
        </div>
      ) : (
        <div className="pt-8">
          {rows.length > 0 ? (
            <SightingGrid rows={rows} showObserver={false} eager />
          ) : own ? (
            <div className="max-w-lg">
              <p className="text-xl font-semibold">Your sightings will appear here</p>
              <p className="mt-1 mb-5 text-soft">
                Start with something close by. A garden lizard counts as much as a leopard.
              </p>
              <Link href="/identify" className="button-primary">
                Identify a photo
              </Link>
            </div>
          ) : (
            <p className="text-soft">{user.displayName} hasn’t shared a sighting yet.</p>
          )}
        </div>
      )}
    </>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex min-w-0 flex-col-reverse justify-end rounded-control border border-line bg-raised px-3 py-3 lg:px-4 lg:py-4">
      <dt className="text-[0.95rem] leading-snug text-soft">{label}</dt>
      <dd className="type-wide text-2xl lg:text-3xl">{value.toLocaleString("en-IN")}</dd>
    </div>
  );
}

function Tab({
  href,
  current,
  children,
}: {
  href: string;
  current: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={`-mb-px border-b-3 px-4 py-3 font-semibold ${current ? "border-primary text-ink" : "border-transparent text-soft hover:text-ink"}`}
    >
      {children}
    </Link>
  );
}

function Box({
  title,
  detail,
  children,
}: {
  title: string;
  detail?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="min-w-0 rounded-control border border-line bg-raised p-5 sm:p-7">
      <h2 className="type-wide text-2xl">{title}</h2>
      {detail && <p className="mt-1 text-soft">{detail}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}
