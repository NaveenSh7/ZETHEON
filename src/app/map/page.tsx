import type { Metadata } from "next";
import { Suspense } from "react";
import { MapExplorer } from "@/components/map/map-explorer";
import { parseMapFilters } from "@/lib/map-filters";

export const metadata: Metadata = {
  title: "Map",
  description: "Explore wildlife sightings across India by place, species and time of year.",
};

export default function MapPage({ searchParams }: PageProps<"/map">) {
  return (
    <>
      <h1 className="sr-only">Map of sightings</h1>
      <Suspense fallback={<div className="h-[calc(100dvh-4rem)] bg-map-outside" />}>
        {searchParams.then((params) => (
          <MapExplorer initialFilters={parseMapFilters(params)} />
        ))}
      </Suspense>
    </>
  );
}
