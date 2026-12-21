import Link from "next/link";
import type { ReactNode } from "react";

/** A pill that applies one filter through the address bar. */
export function FilterLink({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={active ? "true" : undefined}
      className="type-narrow rounded-full border border-line px-3.5 py-1.5 hover:border-ink aria-[current]:border-selected aria-[current]:bg-selected aria-[current]:text-white"
    >
      {children}
    </Link>
  );
}
