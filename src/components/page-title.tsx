import type { ReactNode } from "react";

export function PageTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="pt-10 pb-7 sm:pt-14">
      <h1 className="type-wide text-4xl sm:text-5xl">{title}</h1>
      {children && <div className="mt-3 max-w-2xl text-lg text-soft">{children}</div>}
    </div>
  );
}
