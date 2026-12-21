import { licenseInfo } from "@/lib/records";

export function PhotoCredit({
  credit,
  license,
  sourceUrl,
}: {
  credit: string;
  license: string | null;
  sourceUrl: string | null;
}) {
  const info = licenseInfo(license);
  return (
    <p className="type-narrow mt-2 text-[0.95rem] text-soft">
      Photo:{" "}
      {sourceUrl ? (
        <a className="underline underline-offset-2 hover:text-ink" href={sourceUrl}>
          {credit}
        </a>
      ) : (
        credit
      )}
      {info && (
        <>
          ,{" "}
          <a className="underline underline-offset-2 hover:text-ink" href={info.url}>
            {info.label}
          </a>
        </>
      )}
    </p>
  );
}
