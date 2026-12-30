import { percent } from "@/lib/analytics";

type Row = { label: string; count: number };

/**
 * Counts as lines with a bar for each one's share of the whole, largest first. Past `limit`
 * lines, the rest are added up into one.
 */
export function ShareList({
  rows,
  empty,
  limit = 8,
  rest = "Everything else",
}: {
  rows: Row[];
  empty: string;
  limit?: number;
  rest?: string;
}) {
  const shown = rows.filter((row) => row.count > 0);
  const whole = shown.reduce((sum, row) => sum + row.count, 0);
  if (whole === 0) return <p className="text-soft">{empty}</p>;
  const lines =
    shown.length > limit
      ? [
          ...shown.slice(0, limit - 1),
          {
            label: rest,
            count: shown.slice(limit - 1).reduce((sum, row) => sum + row.count, 0),
          },
        ]
      : shown;
  return (
    <ul className="space-y-3">
      {lines.map((row) => (
        <li key={row.label}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 break-words">{row.label}</span>
            <span className="shrink-0 tabular-nums">
              {row.count.toLocaleString("en-IN")}
              <span className="ml-2 inline-block min-w-[4.5rem] text-right text-soft">
                {percent(row.count, whole)}
              </span>
            </span>
          </div>
          <div className="mt-1.5 h-2 rounded-full bg-mist">
            <div
              className="h-2 rounded-full bg-primary"
              style={{ width: `${Math.max((row.count / whole) * 100, 1)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
