import { niceCeiling, shortDate } from "@/lib/analytics";

/**
 * A bar for each day, oldest on the left. Hovering over or tapping a bar shows its numbers,
 * and the table under the chart has them all, for screen readers too.
 */
export function DayChart<Day extends { day: string }>({
  title,
  days,
  value,
  tip,
  table,
  today,
}: {
  title: string;
  days: Day[];
  /** What each bar's height shows. */
  value: (day: Day) => number;
  /** The bar's numbers, in words. */
  tip: (day: Day) => string;
  table: { headings: string[]; cells: (day: Day) => number[] };
  today: string;
}) {
  const top = niceCeiling(Math.max(...days.map(value)));
  const label = (day: string) => (day === today ? "Today" : shortDate(day));
  return (
    <figure className="min-w-0">
      <figcaption className="type-wide text-xl">{title}</figcaption>
      <div className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-2">
        {/* The scale. Room above it holds the numbers of the bar being looked at. */}
        <div className="relative pt-12 text-right text-[0.8rem] text-soft tabular-nums">
          <span className="absolute top-12 right-0 -translate-y-1/2">
            {top.toLocaleString("en-IN")}
          </span>
          {/* Gives the column the width of its widest number. */}
          <span className="invisible block h-40" aria-hidden>
            {top.toLocaleString("en-IN")}
          </span>
          <span className="absolute top-52 right-0 -translate-y-1/2">0</span>
        </div>
        <div className="pt-12">
          <div
            className="relative flex h-40 items-end gap-[2px] border-t border-b border-t-line/60 border-b-line"
            aria-hidden
          >
            {days.map((day, index) => {
              const height = (value(day) / top) * 100;
              const side =
                index < days.length / 4
                  ? "left-0"
                  : index >= (days.length * 3) / 4
                    ? "right-0"
                    : "left-1/2 -translate-x-1/2";
              return (
                // Tapping focuses the bar, which shows its numbers on a phone. It's left out
                // of the Tab order: the table below is the way through for keyboards.
                <div
                  key={day.day}
                  tabIndex={-1}
                  className="group relative flex h-full min-w-0 flex-1 items-end outline-none"
                >
                  <div
                    className="w-full rounded-t-[4px] bg-primary group-hover:opacity-75 group-focus:opacity-75"
                    style={{ height: `${height}%`, minHeight: value(day) > 0 ? 2 : 0 }}
                  />
                  <p
                    className={`pointer-events-none absolute bottom-full z-10 mb-2 hidden w-max max-w-56 rounded-control bg-ink px-2.5 py-1.5 text-[0.85rem] leading-snug text-paper group-hover:block group-focus:block ${side}`}
                  >
                    <span className="font-semibold">{label(day.day)}</span>
                    <br />
                    {tip(day)}
                  </p>
                </div>
              );
            })}
          </div>
          <div className="mt-1.5 flex justify-between text-[0.8rem] text-soft">
            <span>{label(days[0].day)}</span>
            <span>{label(days.at(-1)!.day)}</span>
          </div>
        </div>
      </div>
      <details className="mt-3">
        <summary className="cursor-pointer text-[0.95rem] font-medium text-primary">
          Show the numbers
        </summary>
        <div className="mt-2 max-h-72 overflow-y-auto rounded-control border border-line">
          <table className="w-full text-[0.95rem] tabular-nums">
            <thead className="sticky top-0 bg-raised">
              <tr>
                <th scope="col" className="px-3 py-2 text-left font-medium">
                  Day
                </th>
                {table.headings.map((heading) => (
                  <th key={heading} scope="col" className="px-3 py-2 text-right font-medium">
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...days].reverse().map((day) => (
                <tr key={day.day} className="border-t border-line">
                  <th scope="row" className="px-3 py-1.5 text-left font-normal">
                    {label(day.day)}
                  </th>
                  {table.cells(day).map((cell, index) => (
                    <td key={index} className="px-3 py-1.5 text-right">
                      {cell.toLocaleString("en-IN")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
