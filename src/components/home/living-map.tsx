"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { fetchMapData, type LoadedMapData, type MapPoint } from "@/lib/map-data";
import { photoVariant } from "@/lib/photo-url";
import { FRAME_HEIGHT, FRAME_WIDTH, project } from "@/lib/projection";
import { MONTHS, plural } from "@/lib/records";
import { themeColor } from "@/lib/theme";
import type { SeasonalSpecies } from "@/server/queries";

const INTRO_MS = 1800;
const HOVER_RADIUS = 14;

type Plotted = MapPoint & { x: number; y: number };

/**
 * India drawn from its sightings. Every dot is a record; choosing a month
 * lights up the ones from that month.
 */
export function LivingMap({
  children,
  outline,
  seasonal,
  currentMonth,
}: {
  children: ReactNode;
  /** SVG path of India, in the projection's frame. */
  outline: string;
  seasonal: SeasonalSpecies;
  /** 1 to 12 */
  currentMonth: number;
}) {
  const router = useRouter();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [month, setMonth] = useState(currentMonth);
  const [data, setData] = useState<LoadedMapData | null>(null);
  const [points, setPoints] = useState<Plotted[]>([]);
  const [hovered, setHovered] = useState<Plotted | null>(null);
  const introDone = useRef(false);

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
    if (!element || !context || points.length === 0) return;

    const dim = themeColor("dot");
    const highlight = themeColor("spark");
    let frame = 0;
    const draw = (reveal: number) => {
      const ratio = window.devicePixelRatio || 1;
      const width = element.clientWidth;
      const height = element.clientHeight;
      element.width = width * ratio;
      element.height = height * ratio;
      const scale = (width * ratio) / FRAME_WIDTH;
      const dot = Math.max(1.1, width / 430) * ratio;
      context.clearRect(0, 0, element.width, element.height);

      // North to south, the way the country is read on a map.
      const horizon = reveal * FRAME_HEIGHT * 1.02;
      context.fillStyle = dim;
      for (const point of points) {
        if (point.month === month || point.y > horizon) continue;
        context.beginPath();
        context.arc(point.x * scale, point.y * scale, dot, 0, Math.PI * 2);
        context.fill();
      }
      context.fillStyle = highlight;
      for (const point of points) {
        if (point.month !== month || point.y > horizon) continue;
        context.beginPath();
        context.arc(point.x * scale, point.y * scale, dot * 1.75, 0, Math.PI * 2);
        context.fill();
      }
    };

    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (introDone.current || still) {
      introDone.current = true;
      draw(1);
    } else {
      const start = performance.now();
      const step = (now: number) => {
        const progress = Math.min(1, (now - start) / INTRO_MS);
        draw(1 - (1 - progress) ** 3);
        if (progress < 1) frame = requestAnimationFrame(step);
        else introDone.current = true;
      };
      frame = requestAnimationFrame(step);
    }

    const resize = new ResizeObserver(() => {
      if (introDone.current) draw(1);
    });
    resize.observe(element);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
    };
  }, [points, month]);

  const nearest = (event: { clientX: number; clientY: number }) => {
    const box = canvas.current!.getBoundingClientRect();
    const scale = FRAME_WIDTH / box.width;
    const x = (event.clientX - box.left) * scale;
    const y = (event.clientY - box.top) * scale;
    let best: Plotted | null = null;
    let bestDistance = (HOVER_RADIUS * scale) ** 2;
    for (const point of points) {
      if (point.month !== month) continue;
      const distance = (point.x - x) ** 2 + (point.y - y) ** 2;
      if (distance < bestDistance) {
        best = point;
        bestDistance = distance;
      }
    }
    return best;
  };

  const lit = points.filter((point) => point.month === month);
  const litSpecies = new Set(lit.map((point) => point.species)).size;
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
              aria-label={`Map of India showing ${lit.length} sightings from ${MONTHS[month - 1]}`}
              className={`absolute inset-0 size-full ${hovered ? "cursor-pointer" : ""}`}
              onPointerMove={(event) => setHovered(nearest(event))}
              onPointerLeave={() => setHovered(null)}
              onClick={(event) => {
                const point = nearest(event);
                if (point) router.push(`/sightings/${point.id}`);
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
          <fieldset>
            <legend className="mb-2 text-white/85">
              <span aria-live="polite">
                {points.length > 0
                  ? `${MONTHS[month - 1]}: ${plural(lit.length, "sighting")} of ${plural(litSpecies, "species", "species")} on the map`
                  : "Choose a month to see what was recorded"}
              </span>
            </legend>
            <div className="grid grid-cols-6 gap-1 sm:grid-cols-12">
              {MONTHS.map((label, index) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={month === index + 1}
                  aria-label={label}
                  onClick={() => {
                    setMonth(index + 1);
                    setHovered(null);
                  }}
                  className="type-narrow rounded-[5px] bg-white/10 py-2.5 text-white hover:bg-white/20 aria-pressed:bg-accent aria-pressed:font-semibold aria-pressed:text-on-accent"
                >
                  {label.slice(0, 3)}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
      </section>

      <section className="bg-tint">
        <div className="shell py-12">
          <h2 className="type-wide text-[1.7rem] sm:text-4xl">
            Look out for these in {MONTHS[month - 1]}
          </h2>
          <p className="mt-2 max-w-2xl text-soft">
            These turn up in India’s records more in {MONTHS[month - 1]} than in most other months.
          </p>
          <ul className="mt-7 grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-6">
            {seasonal[month - 1].map((species) => (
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
                  <span className="type-narrow block text-[0.95rem] text-soft">
                    {Math.round(species.share * 100)}% of records are from {MONTHS[month - 1]}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
