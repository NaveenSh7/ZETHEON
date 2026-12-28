"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { MenuIcon } from "./icons";

const LINKS = [
  { href: "/map", label: "Map" },
  { href: "/sightings", label: "Sightings" },
  { href: "/species", label: "Species" },
  { href: "/communities", label: "Communities" },
];

export function NavLinks({ pathname, stacked }: { pathname?: string; stacked?: boolean }) {
  return (
    <ul className={stacked ? "flex flex-col" : "flex items-center gap-1"}>
      {LINKS.map(({ href, label }) => {
        const active = pathname === href || pathname?.startsWith(`${href}/`);
        return (
          <li key={href}>
            <Link
              href={href}
              aria-current={active ? "page" : undefined}
              className={
                stacked
                  ? "block rounded-[5px] px-3 py-2.5 text-ink hover:bg-mist aria-[current]:font-semibold"
                  : "block rounded-control px-3 py-2 font-medium text-white/80 hover:bg-white/10 hover:text-white aria-[current]:text-white aria-[current]:underline aria-[current]:decoration-spark aria-[current]:decoration-[3px] aria-[current]:underline-offset-8"
              }
            >
              {label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function MainNav({ wordmark, account }: { wordmark: ReactNode; account: ReactNode }) {
  const pathname = usePathname();

  // Open menus would otherwise stay open after following one of their links.
  useEffect(() => {
    for (const open of document.querySelectorAll<HTMLDetailsElement>(
      'details[name="site-menu"][open]',
    )) {
      open.open = false;
    }
  }, [pathname]);

  return (
    <>
      <details name="site-menu" className="relative -ml-2 md:hidden">
        <summary
          aria-label="Menu"
          className="grid size-10 list-none place-items-center rounded-control text-white hover:bg-white/10 [&::-webkit-details-marker]:hidden"
        >
          <MenuIcon className="size-6" />
        </summary>
        <nav
          aria-label="Main"
          className="absolute left-0 z-40 mt-2 w-52 rounded-control bg-raised p-1.5 shadow-menu"
        >
          <NavLinks pathname={pathname} stacked />
          {/* Phones have no room for this in the header itself. */}
          <div className="mt-1.5 border-t border-line pt-1.5 sm:hidden">{account}</div>
        </nav>
      </details>
      {wordmark}
      <nav aria-label="Main" className="hidden flex-1 md:block">
        <NavLinks pathname={pathname} />
      </nav>
    </>
  );
}
