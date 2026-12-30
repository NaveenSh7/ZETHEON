import type { Metadata } from "next";
import { PageTitle } from "@/components/page-title";
import { StatusBadge } from "@/components/status-badge";
import { APPROX_RADIUS_KM } from "@/lib/geo";
import { STATUS, describeEvidence, type SightingStatus } from "@/lib/records";

export const metadata: Metadata = {
  title: "How records work",
  description:
    "What Zetheon’s records mean, how locations are protected, and where the data comes from.",
};

export default function AboutPage() {
  return (
    <div className="shell pb-20">
      <PageTitle title="How records work">
        <p>What a sighting on Zetheon can tell you, and what it can’t.</p>
      </PageTitle>
      <div className="max-w-2xl space-y-14 text-lg">
        <section id="status">
          <h2 className="type-wide text-2xl sm:text-3xl">How sure each name is</h2>
          <p className="mt-3">Each record carries one of five labels.</p>
          <dl className="mt-5 space-y-4">
            {(Object.keys(STATUS) as SightingStatus[]).map((status) => (
              <div key={status} className="grid gap-x-6 sm:grid-cols-[11rem_1fr]">
                <dt className="pt-0.5">
                  <StatusBadge status={status} />
                </dt>
                <dd>{STATUS[status].meaning}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-5">
            None of these mean an expert has confirmed the record. Use them as a starting point.
          </p>
        </section>

        <section id="ai">
          <h2 className="type-wide text-2xl sm:text-3xl">What the AI can and can’t do</h2>
          <div className="mt-3 space-y-4">
            <p>
              When you identify a photo, an AI called{" "}
              <a className="text-link" href="https://huggingface.co/imageomics/bioclip-2.5-vith14">
                BioCLIP 2.5
              </a>{" "}
              compares it with every species recorded in India. It leans towards species already
              recorded in the state where the photo was taken.
            </p>
            <p>
              We tested it on 400 clear photos from India that it had never seen. Its first answer
              was the right species for about 8 in 10, and the right one was among its top five for
              more than 9 in 10. Expect less from blurry or distant photos. It gives a single name
              only when it is very sure, and even then it was wrong about 1 time in 16.
            </p>
            <p>
              Some of its mistakes are bad ones. It once took a king cobra for a bird. Never use a
              name from Zetheon to decide whether something is safe to eat, touch or go near.
            </p>
            <p>
              The AI’s suggestion never counts towards agreement on a name. Only people’s do. Photos
              are not kept unless the person adds them to the map.
            </p>
          </div>
        </section>

        <section id="evidence">
          <h2 className="type-wide text-2xl sm:text-3xl">How we know the time and place</h2>
          <p className="mt-3">Each sighting shared on Zetheon says where its location came from.</p>
          <dl className="mt-5 space-y-4">
            {(["live", "photo", "hand"] as const).map((source) => {
              const { label, meaning } = describeEvidence(source, source);
              return (
                <div key={source} className="grid gap-x-6 sm:grid-cols-[11rem_1fr]">
                  <dt className="font-medium">{label}</dt>
                  <dd>{meaning}</dd>
                </div>
              );
            })}
          </dl>
          <div className="mt-5 space-y-4">
            <p>
              Photos taken in Zetheon are the strongest evidence, but none of these are proof. The
              data in a photo can be edited, and a phone can be made to report a false location.
            </p>
            <p>
              Many phones remove the location from a photo when you choose it from your gallery, so
              a location added by hand doesn’t mean anyone is being dishonest. The same photo can’t
              be added twice.
            </p>
          </div>
        </section>

        <section id="locations">
          <h2 className="type-wide text-2xl sm:text-3xl">Location privacy</h2>
          <div className="mt-3 space-y-4">
            <p>
              An exact location can lead people to a rare animal’s nest or den. For sightings shared
              on Zetheon, we show only an approximate point, up to about {APPROX_RADIUS_KM} km away,
              when:
            </p>
            <ul className="list-disc space-y-1 pl-6">
              <li>the species is threatened, or its location is protected on iNaturalist;</li>
              <li>anyone, or the AI, has suggested it might be one of those species;</li>
              <li>only the AI has named it;</li>
              <li>the person who shared it hasn’t named it and others haven’t agreed on a name;</li>
              <li>the person who shared it asked to keep the location private.</li>
            </ul>
            <p>
              In those cases only the person who shared the sighting can see its exact location and
              place name. Location data hidden inside uploaded photos is always removed.
            </p>
            <p>
              Notes and comments are public, so don’t describe how to reach a nest, den or roost in
              them.
            </p>
          </div>
        </section>

        <section id="visits">
          <h2 className="type-wide text-2xl sm:text-3xl">Visits we count</h2>
          <div className="mt-3 space-y-4">
            <p>
              To see how Zetheon is used, we count the pages people open and the photos given to the
              AI. We keep which page it was, the site that linked to it, whether it was a phone or a
              computer, whether the person was logged in, and what the AI answered. Photos given to
              the AI aren’t kept.
            </p>
            <p>
              No cookies are used for this, and nothing we keep says who you are. Each visitor gets
              a code made from their internet address and browser with a secret we replace every
              day, so the same person gets a new code each day and old codes can’t be traced back.
              These details are deleted after 90 days; only daily totals are kept.
            </p>
          </div>
        </section>

        <section id="limits">
          <h2 className="type-wide text-2xl sm:text-3xl">What sightings can’t tell you</h2>
          <p className="mt-3">
            Sightings show where people looked, not only where wildlife lives. An empty patch on the
            map may just mean nobody has recorded there. Zetheon holds a sample of open records
            spread across states and months, so don’t read the number of dots as how common
            something is.
          </p>
        </section>

        <section id="sources">
          <h2 className="type-wide text-2xl sm:text-3xl">Sources and licences</h2>
          <ul className="mt-3 space-y-3">
            <li>
              Open records, species photos and monthly totals:{" "}
              <a className="text-link" href="https://www.inaturalist.org">
                iNaturalist
              </a>{" "}
              contributors. Photos are CC0, CC BY or CC BY-SA, credited on each sighting’s and
              species’ own page.
            </li>
            <li>
              Species descriptions:{" "}
              <a className="text-link" href="https://en.wikipedia.org">
                Wikipedia
              </a>
              , CC BY-SA 4.0, shortened.
            </li>
            <li>Conservation status: IUCN Red List categories as listed by iNaturalist.</li>
            <li>
              Photo identification:{" "}
              <a className="text-link" href="https://huggingface.co/imageomics/bioclip-2.5-vith14">
                BioCLIP 2.5
              </a>{" "}
              by the Imageomics Institute, MIT licence.
            </li>
            <li>
              State boundaries:{" "}
              <a className="text-link" href="https://github.com/datameet/maps">
                DataMeet
              </a>
              , CC BY 4.0, simplified. Base map:{" "}
              <a className="text-link" href="https://openfreemap.org">
                OpenFreeMap
              </a>
              ,{" "}
              <a className="text-link" href="https://www.openmaptiles.org/">
                OpenMapTiles
              </a>{" "}
              and{" "}
              <a className="text-link" href="https://www.openstreetmap.org/copyright">
                OpenStreetMap
              </a>{" "}
              contributors.
            </li>
            <li>
              Satellite map:{" "}
              <a className="text-link" href="https://s2maps.eu">
                Sentinel-2 cloudless - https://s2maps.eu
              </a>{" "}
              by{" "}
              <a className="text-link" href="https://eox.at">
                EOX IT Services GmbH
              </a>{" "}
              (Contains modified Copernicus Sentinel data 2024), CC BY-NC-SA 4.0. Hills on the
              terrain map:{" "}
              <a
                className="text-link"
                href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md"
              >
                Mapzen terrain tiles
              </a>
              , with SRTM and GMTED2010 heights courtesy of the U.S. Geological Survey and ETOPO1
              from NOAA.
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
}
