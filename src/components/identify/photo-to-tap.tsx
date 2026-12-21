"use client";

import { useState } from "react";
import { FOCUS_SIZE, type Focus } from "@/lib/identify";

/** Where the square that gets a closer look sits, as percentages of the photo. */
function boxStyle(focus: Focus, size: { width: number; height: number }) {
  const side = FOCUS_SIZE * Math.min(size.width, size.height);
  const along = (centre: number, length: number) => ({
    start: (Math.min(Math.max(centre * length - side / 2, 0), length - side) / length) * 100,
    span: (side / length) * 100,
  });
  const x = along(focus.x, size.width);
  const y = along(focus.y, size.height);
  return { left: `${x.start}%`, top: `${y.start}%`, width: `${x.span}%`, height: `${y.span}%` };
}

/**
 * The AI sees a small square copy of the photo, so an animal that is far away
 * can be lost in it. Tapping the animal has the AI look at just that part.
 */
export function PhotoToTap({
  src,
  focus,
  busy,
  hint,
  onTap,
  onWhole,
}: {
  src: string;
  focus: Focus | null;
  busy: boolean;
  /** Whether to mention that tapping looks closer. */
  hint: boolean;
  onTap: (focus: Focus) => void;
  onWhole: () => void;
}) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  return (
    <div>
      <button
        type="button"
        disabled={busy}
        aria-label="Look closer at part of the photo. From the keyboard, this looks at the middle."
        className="relative block w-fit max-w-full cursor-crosshair overflow-hidden rounded-photo bg-mist disabled:cursor-progress"
        onClick={(event) => {
          const area = event.currentTarget.getBoundingClientRect();
          // A key press has no position.
          const pressed = event.detail === 0;
          onTap({
            x: pressed ? 0.5 : (event.clientX - area.left) / area.width,
            y: pressed ? 0.5 : (event.clientY - area.top) / area.height,
          });
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- a local preview, not a served image */}
        <img
          src={src}
          alt="Your photo"
          className="max-h-[72dvh] w-auto max-w-full"
          onLoad={(event) =>
            setSize({
              width: event.currentTarget.naturalWidth,
              height: event.currentTarget.naturalHeight,
            })
          }
        />
        {focus && size && (
          <span
            aria-hidden="true"
            className="absolute rounded-photo border-3 border-white shadow-[0_0_0_2px_rgb(0_0_0/0.55),0_0_0_100vmax_rgb(0_0_0/0.4)]"
            style={boxStyle(focus, size)}
          />
        )}
      </button>
      <p className="mt-3 text-[0.95rem] text-soft">
        {focus ? (
          <>
            Looking only inside the square.{" "}
            <button type="button" className="text-link" onClick={onWhole} disabled={busy}>
              Use the whole photo
            </button>
          </>
        ) : (
          hint && "Is it small or off to one side? Tap it and the AI will look closer."
        )}
      </p>
    </div>
  );
}
