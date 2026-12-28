import Link from "next/link";
import { Suspense } from "react";
import { logOut } from "@/server/actions";
import { getAdminAccess } from "@/server/admin";
import { MainNav, NavLinks } from "./main-nav";
import { Avatar } from "./avatar";
import { CameraIcon } from "./icons";

function Wordmark() {
  return (
    <Link href="/" className="flex items-center gap-2.5 text-white" aria-label="Zetheon home">
      <svg viewBox="0 0 20 20" className="size-6 fill-spark" aria-hidden="true">
        {[3, 10, 17].map((x) => (
          <g key={x}>
            <circle cx={x} cy="3" r="2.600" />
            <circle cx={x} cy="17" r="2.600" />
          </g>
        ))}
        <circle cx="10" cy="10" r="2.600" />
      </svg>
      <span className="type-wide text-[1.4rem]">Zetheon</span>
    </Link>
  );
}

const MENU_ITEM = "block w-full rounded-[5px] px-3 py-2.5 text-left text-ink hover:bg-mist";

/** The account part of the menu on phones. */
async function PhoneAccount() {
  const { viewer, allowed } = await getAdminAccess();
  if (!viewer) {
    return (
      <Link href="/login" className={MENU_ITEM}>
        Log in
      </Link>
    );
  }
  return (
    <>
      <p className="flex items-center gap-2 px-3 pt-1.5 text-[0.95rem] text-soft">
        <Avatar name={viewer.displayName} url={viewer.avatarUrl} size="sm" />
        <span className="truncate">{viewer.displayName}</span>
      </p>
      <Link href={`/people/${viewer.username}`} className={MENU_ITEM}>
        Your profile
      </Link>
      <Link href={`/people/${viewer.username}?tab=settings`} className={MENU_ITEM}>
        Settings
      </Link>
      {allowed && (
        <Link href="/admin" className={MENU_ITEM}>
          Admin
        </Link>
      )}
      <form action={logOut}>
        <button className={MENU_ITEM}>Log out</button>
      </form>
    </>
  );
}

async function AccountMenu() {
  const { viewer, allowed } = await getAdminAccess();
  if (!viewer) {
    return (
      <Link
        href="/login"
        className="hidden rounded-control px-3 py-2 font-medium text-white hover:bg-white/10 sm:block"
      >
        Log in
      </Link>
    );
  }
  return (
    <details className="group relative hidden sm:block" name="site-menu">
      <summary className="flex list-none items-center gap-2 rounded-control py-1.5 pr-1.5 pl-1.5 font-medium text-white lg:pr-3 hover:bg-white/10 [&::-webkit-details-marker]:hidden">
        <Avatar name={viewer.displayName} url={viewer.avatarUrl} size="md" />
        {/* Tablets only have room for the photo. */}
        <span className="hidden max-w-32 truncate lg:block">{viewer.displayName}</span>
        <span className="sr-only lg:hidden">Your account</span>
      </summary>
      <div className="absolute right-0 z-40 mt-2 w-52 rounded-control bg-raised p-1.5 text-ink shadow-menu">
        <Link
          href={`/people/${viewer.username}`}
          className="block rounded-[5px] px-3 py-2 hover:bg-mist"
        >
          Your profile
        </Link>
        <Link
          href={`/people/${viewer.username}?tab=settings`}
          className="block rounded-[5px] px-3 py-2 hover:bg-mist"
        >
          Settings
        </Link>
        {allowed && (
          <Link href="/admin" className="block rounded-[5px] px-3 py-2 hover:bg-mist">
            Admin
          </Link>
        )}
        <form action={logOut}>
          <button className="block w-full rounded-[5px] px-3 py-2 text-left hover:bg-mist">
            Log out
          </button>
        </form>
      </div>
    </details>
  );
}

export function SiteHeader() {
  return (
    <header className="relative z-30 bg-deep">
      <div className="shell flex h-16 items-center gap-2 lg:gap-8">
        <Suspense
          fallback={
            <>
              <Wordmark />
              <nav aria-label="Main" className="hidden flex-1 md:block">
                <NavLinks />
              </nav>
            </>
          }
        >
          <MainNav
            wordmark={<Wordmark />}
            account={
              <Suspense>
                <PhoneAccount />
              </Suspense>
            }
          />
        </Suspense>
        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          <Suspense fallback={<span className="w-16 max-sm:hidden" />}>
            <AccountMenu />
          </Suspense>
          <Link href="/identify" className="button-primary px-3 py-2.5 whitespace-nowrap sm:px-4">
            <CameraIcon className="size-5" />
            {/* Tablets are short of room once all the links are showing. */}
            <span className="hidden lg:inline">Identify a photo</span>
            <span className="lg:hidden">Identify</span>
          </Link>
        </div>
      </div>
    </header>
  );
}
