import Link from "next/link";

/** A number with what it counts, in the rows at the top of admin pages. */
export function Tile({
  value,
  label,
  note,
  href,
}: {
  value: number;
  label: string;
  note: string;
  href?: string;
}) {
  return (
    <div className="relative flex min-w-0 flex-col rounded-control border border-line bg-raised p-4 has-[a:hover]:border-ink">
      <dt className="order-2 text-[0.95rem] leading-snug">
        {href ? (
          // Stretched over the whole box, so the box is the link.
          <Link href={href} className="after:absolute after:inset-0 hover:underline">
            {label}
          </Link>
        ) : (
          label
        )}
      </dt>
      <dd className="type-wide order-1 text-3xl">{value.toLocaleString("en-IN")}</dd>
      <dd className="order-3 mt-1 text-[0.85rem] text-soft">{note}</dd>
    </div>
  );
}
