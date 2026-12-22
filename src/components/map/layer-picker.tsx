"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { MAP_VIEWS, type MapLook, type MapViewId } from "@/lib/map-views";
import { DEFAULT_THEME, currentTheme, onThemeChange } from "@/lib/theme";
import { LayersIcon } from "../icons";

/**
 * A "Layers" button in the corner of the map, as on other map sites. It opens a panel for
 * choosing the map type and the details drawn on it.
 */
export function LayerPicker({
  look,
  onChange,
}: {
  look: MapLook;
  onChange: (look: MapLook) => void;
}) {
  const [open, setOpen] = useState(false);
  const theme = useSyncExternalStore(onThemeChange, currentTheme, () => DEFAULT_THEME.id);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useId();

  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  // The drawn maps follow the site's colours. The photo looks the same in both themes.
  const preview = (view: MapViewId) =>
    `/map-views/${view === "satellite" ? "satellite" : `${view}-${theme}`}.webp`;
  // Like other map sites, the button shows what you'd most likely switch to.
  const suggested = look.view === "satellite" ? "map" : "satellite";

  return (
    <div ref={root} className="absolute bottom-3 left-3 z-10">
      {open && (
        <div
          id={panel}
          role="group"
          aria-label="Map layers"
          className="absolute bottom-full left-0 mb-2 w-[min(19rem,calc(100vw-1.5rem))] rounded-control bg-raised p-3 shadow-menu"
        >
          <p id={`${panel}-type`} className="font-semibold">
            Map type
          </p>
          <div
            role="group"
            aria-labelledby={`${panel}-type`}
            className="mt-2 grid grid-cols-3 gap-2"
          >
            {MAP_VIEWS.map((view) => {
              const chosen = look.view === view.id;
              return (
                <button
                  key={view.id}
                  type="button"
                  aria-pressed={chosen}
                  onClick={() => onChange({ ...look, view: view.id })}
                  className="group rounded-control p-0.5 text-center"
                >
                  <Image
                    src={preview(view.id)}
                    alt=""
                    width={80}
                    height={80}
                    unoptimized
                    className={`aspect-square w-full rounded-control object-cover ${chosen ? "ring-3 ring-primary" : "ring-1 ring-line group-hover:ring-edge"}`}
                  />
                  <span
                    className={`mt-1.5 block text-[0.9rem] leading-tight ${chosen ? "font-semibold text-ink" : "text-soft group-hover:text-ink"}`}
                  >
                    {view.label}
                  </span>
                </button>
              );
            })}
          </div>
          <fieldset className="mt-4">
            <legend className="font-semibold">Map details</legend>
            <label className="mt-2 flex cursor-pointer items-center gap-2.5">
              <input
                type="checkbox"
                checked={look.protectedAreas}
                onChange={(event) => onChange({ ...look, protectedAreas: event.target.checked })}
                className="size-4.5 accent-primary"
              />
              Protected areas
            </label>
            <label className="mt-1.5 flex cursor-pointer items-center gap-2.5">
              <input
                type="checkbox"
                checked={look.labels}
                onChange={(event) => onChange({ ...look, labels: event.target.checked })}
                className="size-4.5 accent-primary"
              />
              Place names
            </label>
          </fieldset>
        </div>
      )}
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panel : undefined}
        onClick={() => setOpen(!open)}
        className="relative block size-16 overflow-hidden rounded-control border-2 border-raised bg-mist shadow-menu sm:size-[4.5rem]"
      >
        <Image
          src={preview(suggested)}
          alt=""
          fill
          sizes="72px"
          unoptimized
          className="object-cover"
        />
        <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-linear-to-t from-[rgb(0_0_0/0.8)] to-transparent pt-4 pb-1 text-[0.8rem] font-semibold text-white">
          <LayersIcon className="size-3.5" />
          Layers
        </span>
      </button>
    </div>
  );
}
