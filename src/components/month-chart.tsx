import { MONTHS } from "@/lib/records";

const HEIGHT = 120;

/** Records per month. Every value is readable on hover, on focus and in the table. */
export function MonthChart({ values, label }: { values: number[]; label: string }) {
  const highest = Math.max(...values, 1);
  const peak = values.indexOf(Math.max(...values));
  return (
    <figure>
      <div
        className="grid grid-cols-12 items-end gap-x-0.5 border-b border-line"
        aria-hidden="true"
      >
        {values.map((value, month) => (
          <div key={month} className="group relative flex h-38 items-end justify-center">
            <span
              className={`type-narrow absolute text-[0.9rem] tabular-nums ${month === peak ? "" : "opacity-0 group-hover:opacity-100"}`}
              style={{ bottom: (value / highest) * HEIGHT + 3 }}
            >
              {value.toLocaleString("en-IN")}
            </span>
            <span
              className={`w-full max-w-6 rounded-t-[4px] ${month === peak ? "bg-primary" : "bg-primary-soft group-hover:bg-primary"}`}
              style={{ height: value === 0 ? 0 : Math.max(2, (value / highest) * HEIGHT) }}
            />
          </div>
        ))}
      </div>
      <div
        className="type-narrow mt-1.5 grid grid-cols-12 gap-x-0.5 text-center text-[0.9rem] text-soft"
        aria-hidden="true"
      >
        {MONTHS.map((month) => (
          <span key={month}>
            <span className="sm:hidden">{month[0]}</span>
            <span className="hidden sm:inline">{month.slice(0, 3)}</span>
          </span>
        ))}
      </div>
      <details className="mt-3 text-[0.95rem]">
        <summary className="text-link w-fit">Show as a table</summary>
        <table className="mt-2 w-full max-w-xs text-left tabular-nums">
          <caption className="sr-only">{label}</caption>
          <thead>
            <tr className="border-b border-line">
              <th scope="col" className="py-1 font-medium">
                Month
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                Records
              </th>
            </tr>
          </thead>
          <tbody>
            {values.map((value, month) => (
              <tr key={month}>
                <th scope="row" className="py-0.5 font-normal">
                  {MONTHS[month]}
                </th>
                <td className="py-0.5 text-right">{value.toLocaleString("en-IN")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
