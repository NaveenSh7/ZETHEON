"use client";

import { useEffect, useRef, useState } from "react";
import type { Marker } from "maplibre-gl";
import { themeColor } from "@/lib/theme";
import { LocateIcon } from "../icons";
import { useMap } from "./use-map";

export type Coordinates = { lat: number; lng: number };

/** Click the map, use the device's location, or type coordinates. */
export function LocationPicker({
  value,
  onChange,
  error,
}: {
  value: Coordinates | null;
  onChange: (value: Coordinates) => void;
  error?: string;
}) {
  const { container, map, failed } = useMap();
  const marker = useRef<Marker | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const latest = useRef(onChange);

  useEffect(() => {
    latest.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (!map) return;
    map.getCanvas().style.cursor = "crosshair";
    const onClick = (event: { lngLat: { lng: number; lat: number } }) =>
      latest.current({
        lat: Number(event.lngLat.lat.toFixed(5)),
        lng: Number(event.lngLat.lng.toFixed(5)),
      });
    map.on("click", onClick);
    return () => {
      map.off("click", onClick);
      marker.current = null;
    };
  }, [map]);

  useEffect(() => {
    if (!map || !value) return;
    let cancelled = false;
    import("maplibre-gl").then(({ Marker }) => {
      if (cancelled) return;
      if (!marker.current) {
        const created = new Marker({ color: themeColor("map-community"), draggable: true })
          .setLngLat(value)
          .addTo(map);
        created.on("dragend", () => {
          const { lat, lng } = created.getLngLat();
          latest.current({ lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) });
        });
        marker.current = created;
      } else {
        marker.current.setLngLat(value);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [map, value]);

  const locate = () => {
    setNote(null);
    if (!navigator.geolocation) {
      setNote("This browser can’t share your location. Click the map instead.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        const point = {
          lat: Number(coords.latitude.toFixed(5)),
          lng: Number(coords.longitude.toFixed(5)),
        };
        onChange(point);
        map?.flyTo({ center: point, zoom: 13 });
      },
      () => {
        setLocating(false);
        setNote(
          "Your location isn’t available. Allow it in your browser, or click the map instead.",
        );
      },
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  };

  return (
    <div>
      <div
        className={`relative h-80 overflow-hidden rounded-control border bg-map-outside sm:h-96 ${error ? "border-alert" : "border-line"}`}
      >
        <div
          ref={container}
          role="application"
          aria-label="Map for marking where you saw it. You can also use your location or type coordinates below."
          className="size-full"
        />
        {failed && (
          <p className="absolute inset-0 grid place-items-center p-6 text-center">
            The map couldn’t load. You can still use your location or type coordinates.
          </p>
        )}
      </div>
      {error && <p className="mt-1.5 text-[0.95rem] font-medium text-alert">{error}</p>}
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <button type="button" onClick={locate} disabled={locating} className="button-quiet">
          <LocateIcon className="size-5" />
          {locating ? "Finding you" : "Use my location"}
        </button>
        <CoordinateFields
          key={value ? `${value.lat},${value.lng}` : "empty"}
          value={value}
          onCommit={onChange}
        />
      </div>
      {note && (
        <p role="status" className="mt-2 text-[0.95rem] text-alert">
          {note}
        </p>
      )}
      <input type="hidden" name="lat" value={value?.lat ?? ""} />
      <input type="hidden" name="lng" value={value?.lng ?? ""} />
    </div>
  );
}

/** Only reports a location once both numbers are filled in. */
function CoordinateFields({
  value,
  onCommit,
}: {
  value: Coordinates | null;
  onCommit: (value: Coordinates) => void;
}) {
  const [lat, setLat] = useState(value ? String(value.lat) : "");
  const [lng, setLng] = useState(value ? String(value.lng) : "");
  const commit = () => {
    if (!lat.trim() || !lng.trim()) return;
    const next = { lat: Number(lat), lng: Number(lng) };
    if (!(Math.abs(next.lat) <= 85 && Math.abs(next.lng) <= 180)) return;
    if (next.lat !== value?.lat || next.lng !== value?.lng) onCommit(next);
  };
  const fields = [
    { label: "Latitude", text: lat, set: setLat },
    { label: "Longitude", text: lng, set: setLng },
  ];
  return fields.map((field) => (
    <label key={field.label} className="block">
      <span className="block text-[0.95rem] text-soft">{field.label}</span>
      <input
        inputMode="decimal"
        value={field.text}
        className="field w-32 py-2 tabular-nums"
        onChange={(event) => field.set(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit();
          }
        }}
      />
    </label>
  ));
}
