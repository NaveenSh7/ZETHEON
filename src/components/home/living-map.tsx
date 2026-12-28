"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { fetchMapData, type LoadedMapData, type MapPoint } from "@/lib/map-data";
import { photoVariant } from "@/lib/photo-url";
import { FRAME_HEIGHT, FRAME_WIDTH, project } from "@/lib/projection";
import { MONTHS, plural } from "@/lib/records";
import { themeColor } from "@/lib/theme";
import type { SeasonalSpecies, ZetheonMonths } from "@/server/queries";
import { PauseIcon, PlayIcon } from "../icons";

const INTRO_MS = 1800;
const HOVER_RADIUS = 14;
/** How long each month stays on the map while the year plays. */
const STEP_MS = 1600;
const FADE_MS = 500;

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const subscribeMotion = (listener: () => void) => {
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
};

type Plotted = MapPoint & { x: number; y: number };

/** Whether a dot is lit: every dot for 0, otherwise the dots from that month. */
const isLit = (point: Plotted, key: number) => key === 0 || point.month === key;

/** Zetheon's own sightings unless someone switches to the open records. */
type Source = "zetheon" | "open";

const SOURCES: [Source, string][] = [
  ["zetheon", "Zetheon"],
  ["open", "Open records"],
];

/**
 * India drawn from its sightings. Every dot is a record. It starts with every sighting shared
 * on Zetheon lit, so a new one shows straight away; choosing a month narrows it to that month.
 * The open records are a switch away, and there the year plays on its own, a month at a time,
 * lighting up that month's records; choosing a month stops it there.
 */
export function LivingMap({
  children,
  outline,
  seasonal,
  zetheon,
  currentMonth,
}: {
  children: ReactNode;
  /** SVG path of India, in the projection's frame. */
  outline: string;
  seasonal: SeasonalSpecies;
  zetheon: ZetheonMonths;
  /** 1 to 12 */
  currentMonth: number;
}) {
  const router = useRouter();
  const canvas = useRef<HTMLCanvasElement>(null);
  /** The month chosen, which the species below follow. */
  const [month, setMonth] = useState(currentMonth);
  /** The month lit on the map, which moves on while the year plays. */
  const [frame, setFrame] = useState(currentMonth);
  const [data, setData] = useState<LoadedMapData | null>(null);
  const [allPoints, setPoints] = useState<Plotted[]>([]);
  const [source, setSource] = useState<Source>("zetheon");
  /** On Zetheon, every month is lit until someone picks one. */
  const [allYear, setAllYear] = useState(true);
  const showAll = source === "zetheon" && allYear;
  /** What is lit: 0 for every month, or the month. */
  const lightKey = showAll ? 0 : frame;
  const points = useMemo(
    () => allPoints.filter((point) => point.community === (source === "zetheon")),
    [allPoints, source],
  );
  const [hovered, setHovered] = useState<Plotted | null>(null);
  const introDone = useRef(false);
  const [ready, setReady] = useState(false);
  // "auto" plays unless the device asks for less motion. Pressing Play or Pause decides.
  const [choice, setChoice] = useState<"auto" | "playing" | "paused">("auto");
  const still = useSyncExternalStore(
    subscribeMotion,
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => true,
  );
  const [holding, setHolding] = useState(false);
  const [onScreen, setOnScreen] = useState(true);
  const shown = useRef<{ from: number | null; to: number }>({ from: null, to: 0 });
  const playing = !showAll && (choice === "playing" || (choice === "auto" && !still));
  // Holds still while someone looks closely, or when the map is scrolled out of view.
  const running = playing && ready && !holding && onScreen && points.length > 0;

  useEffect(() => {
    const controller = new AbortController();
    fetchMapData(controller.signal)
      .then((loaded) => {
        setData(loaded);
        setPoints(
          loaded.points.map((point) => {
            const [x, y] = project(point.lng, point.lat);
            return { ...point, x, y };
          }),
        );
      })
      .catch((error) => {
        // The outline and everything below still work without the dots.
        if (!controller.signal.aborted) console.error(error);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;
    if (points.length === 0) {
      // Nothing to show from this source: clear what the other one left.
      context.clearRect(0, 0, element.width, element.height);
      return;
    }

    const dim = themeColor("dot");
    const highlight = themeColor("spark");
    const reduce = window.matchMedia(REDUCED_MOTION).matches;
    let frameRequest = 0;
    // Fades from the month that was lit to this one.
    const from = shown.current.to === lightKey ? shown.current.from : shown.current.to;
    shown.current = { from, to: lightKey };

    const draw = (reveal: number, fade: number) => {
      const ratio = window.devicePixelRatio || 1;
      const width = element.clientWidth;
      const height = element.clientHeight;
      element.width = width * ratio;
      element.height = height * ratio;
      const scale = (width * ratio) / FRAME_WIDTH;
      const dot = Math.max(1.1, width / 430) * ratio;
      context.clearRect(0, 0, element.width, element.height);
      const circle = (point: Plotted, radius: number) => {
        context.beginPath();
        context.arc(point.x * scale, point.y * scale, radius, 0, Math.PI * 2);
        context.fill();
      };

      // North to south, the way the country is read on a map.
      const horizon = reveal * FRAME_HEIGHT * 1.02;
      context.fillStyle = dim;
      for (const point of points) {
        if (point.y > horizon) continue;
        if (isLit(point, lightKey)) context.globalAlpha = 1 - fade;
        circle(point, dot);
        context.globalAlpha = 1;
      }
      context.fillStyle = highlight;
      if (from !== null && from !== lightKey && fade < 1) {
        context.globalAlpha = 1 - fade;
        for (const point of points) {
          if (isLit(point, from) && point.y <= horizon) circle(point, dot * (1.75 - 0.75 * fade));
        }
      }
      context.globalAlpha = fade;
      for (const point of points) {
        if (isLit(point, lightKey) && point.y <= horizon) circle(point, dot * (1 + 0.75 * fade));
      }
      context.globalAlpha = 1;
    };

    const animate = (duration: number, step: (progress: number) => void, done?: () => void) => {
      const start = performance.now();
      const tick = (now: number) => {
        const progress = Math.min(1, (now - start) / duration);
        step(progress);
        if (progress < 1) frameRequest = requestAnimationFrame(tick);
        else done?.();
      };
      frameRequest = requestAnimationFrame(tick);
    };

    if (!introDone.current && !reduce) {
      animate(
        INTRO_MS,
        (progress) => draw(1 - (1 - progress) ** 3, 1),
        () => {
          introDone.current = true;
          setReady(true);
        },
      );
    } else if (!introDone.current || reduce || from === null || from === lightKey) {
      introDone.current = true;
      setReady(true);
      draw(1, 1);
    } else {
      animate(FADE_MS, (progress) => draw(1, 1 - (1 - progress) ** 2));
    }

    const resize = new ResizeObserver(() => {
      if (introDone.current) draw(1, 1);
    });
    resize.observe(element);
    return () => {
      cancelAnimationFrame(frameRequest);
      resize.disconnect();
    };
  }, [points, lightKey]);

  // The year moves on a month at a time.
  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => setFrame((current) => (current % 12) + 1), STEP_MS);
    return () => clearTimeout(timer);
  }, [running, frame]);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const choose = (chosen: number) => {
    setAllYear(false);
    setChoice("paused");
    setMonth(chosen);
    setFrame(chosen);
    setHovered(null);
  };
  const chooseAll = () => {
    setAllYear(true);
    setChoice("paused");
    setHovered(null);
  };
  const togglePlay = () => {
    if (playing) {
      // The species below catch up with the month left on the map.
      setChoice("paused");
      setMonth(frame);
    } else {
      setAllYear(false);
      setChoice("playing");
    }
  };
  const mapLink = showAll
    ? "/map"
    : `/map?month=${frame}${source === "open" ? "&source=open" : ""}`;

  const nearest = (event: { clientX: number; clientY: number }) => {
    const box = canvas.current!.getBoundingClientRect();
    const scale = FRAME_WIDTH / box.width;
    const x = (event.clientX - box.left) * scale;
    const y = (event.clientY - box.top) * scale;
    let best: Plotted | null = null;
    let bestDistance = (HOVER_RADIUS * scale) ** 2;
    for (const point of points) {
      if (!isLit(point, lightKey)) continue;
      const distance = (point.x - x) ** 2 + (point.y - y) ** 2;
      if (distance < bestDistance) {
        best = point;
        bestDistance = distance;
      }
    }
    return best;
  };

  const switchSource = (chosen: Source) => {
    setSource(chosen);
    setHovered(null);
  };
  const lit = points.filter((point) => isLit(point, lightKey));
  // Sightings nobody has named yet are not a species of their own.
  const litSpecies = new Set(
    lit.filter((point) => point.species >= 0).map((point) => point.species),
  ).size;
  const summary = () => {
    if (!data) return "Choose a month to see what was recorded";
    if (source === "zetheon" && points.length === 0) return "Nobody has shared a sighting yet";
    const counted = `${plural(lit.length, "sighting")} of ${plural(litSpecies, "species", "species")}`;
    if (showAll) return `${counted} shared on Zetheon so far`;
    const month = MONTHS[frame - 1];
    if (lit.length === 0) {
      return source === "zetheon"
        ? `${month}: nothing shared on Zetheon yet`
        : `${month}: no open records`;
    }
    return source === "zetheon"
      ? `${month}: ${counted} shared on Zetheon`
      : `${month}: ${counted} from open records`;
  };
  const name = (point: Plotted) =>
    point.species >= 0 ? data!.species[point.species].name : "Not identified yet";

  return (
    <>
      <section className="overflow-hidden bg-deep text-white">
        <div className="shell grid items-center gap-x-10 pt-10 pb-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:pt-6">
          <div className="relative z-10 lg:py-10">{children}</div>
          <div
            className="relative mx-auto w-full max-w-[40rem] lg:-my-2"
            style={{ aspectRatio: `${FRAME_WIDTH} / ${FRAME_HEIGHT}` }}
            onPointerEnter={(event) => event.pointerType === "mouse" && setHolding(true)}
            onPointerLeave={() => setHolding(false)}
          >
            <svg
              viewBox={`0 0 ${FRAME_WIDTH} ${FRAME_HEIGHT}`}
              className="absolute inset-0 size-full"
              aria-hidden="true"
            >
              <path d={outline} className="fill-land stroke-coast" strokeWidth="1.5" />
            </svg>
            <canvas
              ref={canvas}
              role="img"
              aria-label={`Map of India showing ${lit.length} sightings ${showAll ? "shared on Zetheon" : `from ${MONTHS[frame - 1]}`}`}
              title={
                hovered
                  ? undefined
                  : showAll
                    ? "Open the full map"
                    : `Open ${MONTHS[frame - 1]} on the full map`
              }
              className="absolute inset-0 size-full cursor-pointer"
              onPointerMove={(event) => setHovered(nearest(event))}
              onPointerLeave={() => setHovered(null)}
              // A dot opens that sighting. Anywhere else opens the full map at this month.
              onClick={(event) => {
                const point = nearest(event);
                router.push(point ? `/sightings/${point.id}` : mapLink);
              }}
            />
            {hovered && (
              <div
                className="type-narrow pointer-events-none absolute z-10 w-max max-w-52 -translate-x-1/2 -translate-y-full rounded-[5px] bg-raised px-2.5 py-1.5 leading-tight text-ink"
                style={{
                  left: `${Math.min(84, Math.max(16, (hovered.x / FRAME_WIDTH) * 100))}%`,
                  top: `calc(${(hovered.y / FRAME_HEIGHT) * 100}% - 10px)`,
                }}
              >
                <span className="block font-semibold">{name(hovered)}</span>
                <span className="text-soft">
                  {hovered.state}, {hovered.year}
                </span>
              </div>
            )}
          </div>
        </div>
        <div className="shell pb-8">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
            {/* Read out when someone picks a month, not every time the year moves on. */}
            <p aria-live={running ? "off" : "polite"} className="text-white/85">
              {summary()}
            </p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <div
                role="group"
                aria-label="Whose sightings to show"
                className="flex rounded-[6px] bg-white/10 p-0.5"
              >
                {SOURCES.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={source === id}
                    onClick={() => switchSource(id)}
                    className="type-narrow rounded-[5px] px-3 py-1.5 text-white/85 hover:text-white aria-pressed:bg-white aria-pressed:font-semibold aria-pressed:text-deep"
                  >
                    {label}
                  </button>
                ))}
              </div>
              {points.length > 0 && (
                <button
                  type="button"
                  onClick={togglePlay}
                  className="inline-flex items-center gap-1.5 font-medium text-white/85 hover:text-white"
                >
                  {playing ? (
                    <>
                      <PauseIcon className="size-4.5" />
                      Pause
                    </>
                  ) : (
                    <>
                      <PlayIcon className="size-4.5" />
                      Play the year
                    </>
                  )}
                </button>
              )}
              <Link
                href={mapLink}
                className="font-medium text-white underline decoration-white/40 underline-offset-4 hover:decoration-white"
              >
                {showAll ? "See them on the map" : `See ${MONTHS[frame - 1]} on the map`}
              </Link>
            </div>
          </div>
          <fieldset>
            <legend className="sr-only">Show the sightings from</legend>
            <div
              className={
                source === "zetheon"
                  ? "grid grid-cols-7 gap-1 sm:grid-cols-13"
                  : "grid grid-cols-6 gap-1 sm:grid-cols-12"
              }
            >
              {source === "zetheon" && (
                <button
                  type="button"
                  aria-pressed={showAll}
                  aria-label="All months"
                  onClick={chooseAll}
                  className="type-narrow rounded-[5px] bg-white/10 py-2.5 text-white hover:bg-white/20 aria-pressed:bg-accent aria-pressed:font-semibold aria-pressed:text-on-accent"
                >
                  All
                </button>
              )}
              {MONTHS.map((label, index) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={!showAll && frame === index + 1}
                  aria-label={label}
                  onClick={() => choose(index + 1)}
                  className="type-narrow relative overflow-hidden rounded-[5px] bg-white/10 py-2.5 text-white hover:bg-white/20 aria-pressed:bg-accent aria-pressed:font-semibold aria-pressed:text-on-accent"
                >
                  {label.slice(0, 3)}
                  {/* How long until the next month, while the year plays. */}
                  {running && frame === index + 1 && (
                    <span
                      key={frame}
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-[3px] origin-left animate-[month-progress_1.6s_linear_forwards] bg-on-accent/45"
                    />
                  )}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
      </section>

      <section className="bg-tint">
        <div className="shell py-12">
          {source === "zetheon" && allYear ? (
            <>
              <h2 className="type-wide text-[1.7rem] sm:text-4xl">Seen on Zetheon</h2>
              {zetheon.allYear.length > 0 ? (
                <>
                  <p className="mt-2 max-w-2xl text-soft">
                    What people have shared so far, the most seen first. Pick a month to see what
                    turned up then.
                  </p>
                  <SpeciesRow
                    items={zetheon.allYear.map((species) => ({
                      ...species,
                      note: `${plural(species.count, "sighting")} on Zetheon`,
                    }))}
                  />
                </>
              ) : (
                <>
                  <p className="mt-2 max-w-2xl text-soft">
                    Nobody has shared a sighting yet. Seen something? Find out what it is and add it
                    to the map.
                  </p>
                  <div className="mt-6 flex flex-wrap gap-3">
                    <Link href="/identify" className="button-primary">
                      Identify a photo
                    </Link>
                    <button
                      type="button"
                      onClick={() => switchSource("open")}
                      className="button-quiet"
                    >
                      Show open records instead
                    </button>
                  </div>
                </>
              )}
            </>
          ) : source === "zetheon" ? (
            <>
              <h2 className="type-wide text-[1.7rem] sm:text-4xl">
                Seen on Zetheon in {MONTHS[month - 1]}
              </h2>
              {zetheon.months[month - 1].length > 0 ? (
                <>
                  <p className="mt-2 max-w-2xl text-soft">
                    What people have shared from {MONTHS[month - 1]}, the most seen first.
                  </p>
                  <SpeciesRow
                    items={zetheon.months[month - 1].map((species) => ({
                      ...species,
                      note: `${plural(species.count, "sighting")} on Zetheon`,
                    }))}
                  />
                </>
              ) : (
                <>
                  <p className="mt-2 max-w-2xl text-soft">
                    Nobody has shared a sighting from {MONTHS[month - 1]} yet. Seen something? Find
                    out what it is and add it to the map.
                  </p>
                  <div className="mt-6 flex flex-wrap gap-3">
                    <Link href="/identify" className="button-primary">
                      Identify a photo
                    </Link>
                    <button
                      type="button"
                      onClick={() => switchSource("open")}
                      className="button-quiet"
                    >
                      Show open records instead
                    </button>
                  </div>
                </>
              )}
            </>
          ) : (
            <>
              <h2 className="type-wide text-[1.7rem] sm:text-4xl">
                Look out for these in {MONTHS[month - 1]}
              </h2>
              <p className="mt-2 max-w-2xl text-soft">
                These turn up in India’s open records more in {MONTHS[month - 1]} than in most other
                months.
              </p>
              <SpeciesRow
                items={seasonal[month - 1].map((species) => ({
                  ...species,
                  note: `${Math.round(species.share * 100)}% of records are from ${MONTHS[month - 1]}`,
                }))}
              />
            </>
          )}
        </div>
      </section>
    </>
  );
}

/** A row of species photos, each linking to the species. */
function SpeciesRow({
  items,
}: {
  items: { slug: string; commonName: string; photoUrl: string; note: string }[];
}) {
  return (
    <ul className="mt-7 grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-6">
      {items.map((species) => (
        <li key={species.slug}>
          <Link href={`/species/${species.slug}`} className="group block">
            <Image
              src={photoVariant(species.photoUrl, "medium")}
              alt=""
              width={400}
              height={500}
              sizes="(min-width: 64rem) 13rem, 45vw"
              className="aspect-[4/5] w-full rounded-photo bg-paper/60 object-cover"
            />
            <span className="mt-2 block leading-snug font-semibold group-hover:underline group-hover:underline-offset-[3px]">
              {species.commonName}
            </span>
            <span className="type-narrow block text-[0.95rem] text-soft">{species.note}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
