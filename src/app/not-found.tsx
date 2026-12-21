import Link from "next/link";

export default function NotFound() {
  return (
    <div className="shell py-24">
      <h1 className="type-wide text-4xl sm:text-5xl">Nothing to see here</h1>
      <p className="mt-3 max-w-lg text-lg text-soft">
        This page doesn’t exist, or the sighting was removed by the person who shared it.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link href="/map" className="button-primary">
          Explore the map
        </Link>
        <Link href="/species" className="button-quiet">
          Browse species
        </Link>
      </div>
    </div>
  );
}
