import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="mt-auto bg-mist">
      <div className="shell flex flex-col gap-6 py-10 text-[0.95rem] text-soft md:flex-row md:items-start md:justify-between">
        <p className="max-w-xl">
          Open records come from{" "}
          <a className="text-link" href="https://www.inaturalist.org">
            iNaturalist
          </a>{" "}
          contributors, species descriptions from{" "}
          <a className="text-link" href="https://en.wikipedia.org">
            Wikipedia
          </a>
          . Sightings are not population estimates.
        </p>
        <ul className="flex flex-wrap gap-x-6 gap-y-2">
          <li>
            <Link className="text-link" href="/about">
              How records work
            </Link>
          </li>
          <li>
            <Link className="text-link" href="/about#locations">
              Location privacy
            </Link>
          </li>
          <li>
            <Link className="text-link" href="/about#sources">
              Sources and licences
            </Link>
          </li>
        </ul>
      </div>
    </footer>
  );
}
