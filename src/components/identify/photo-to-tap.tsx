"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { TAP_BOX, type Focus } from "@/lib/identify";

type Corner = "nw" | "ne" | "sw" | "se";
type Point = { x: number; y: number };

/** What a drag is doing: drawing a new box, moving the box, or pulling one of its corners. */
type Drag =
  | { kind: "draw"; from: Point; start: Point }
  | { kind: "move"; grab: Point; box: Focus; start: Point }
  | { kind: "corner"; anchor: Point; start: Point };

/** Shorter drags than this, in pixels, are taps. */
const TAP_PX = 8;
/** Boxes can't be pulled smaller than this, in pixels on screen. */
const MIN_PX = 24;
/** How far the arrow keys move or resize the box, as a share of the photo. */
const STEP = 0.05;

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

/** The box between two points, at least MIN_PX across. */
function between(a: Point, b: Point, area: DOMRect): Focus {
  const minX = MIN_PX / area.width;
  const minY = MIN_PX / area.height;
  let x = Math.min(a.x, b.x);
  let y = Math.min(a.y, b.y);
  const width = Math.max(Math.abs(a.x - b.x), minX);
  const height = Math.max(Math.abs(a.y - b.y), minY);
  x = clamp(x, 0, 1 - width);
  y = clamp(y, 0, 1 - height);
  return { x, y, width, height };
}

/** A square around a tapped spot, as the AI saw it before boxes could be drawn. */
function squareAt(point: Point, area: DOMRect): Focus {
  const side = TAP_BOX * Math.min(area.width, area.height);
  const width = side / area.width;
  const height = side / area.height;
  return {
    x: clamp(point.x - width / 2, 0, 1 - width),
    y: clamp(point.y - height / 2, 0, 1 - height),
    width,
    height,
  };
}

const CORNERS: { corner: Corner; className: string }[] = [
  { corner: "nw", className: "-top-5 -left-5 cursor-nwse-resize" },
  { corner: "ne", className: "-top-5 -right-5 cursor-nesw-resize" },
  { corner: "sw", className: "-bottom-5 -left-5 cursor-nesw-resize" },
  { corner: "se", className: "-right-5 -bottom-5 cursor-nwse-resize" },
];

/**
 * The AI sees a small square copy of the photo, so an animal that is far away can be lost
 * in it. Drawing a box around the animal, or tapping it, has the AI look at just that part.
 * The box can then be moved, or pulled bigger or smaller by its corners.
 *
 * On a touch screen the photo fills most of the screen, so a swipe on it scrolls the page
 * as anywhere else, and only taps and the corners belong to the photo. A mouse can still
 * draw and move boxes by dragging.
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
  /** Whether to mention that drawing a box looks closer. */
  hint: boolean;
  onTap: (focus: Focus) => void;
  onWhole: () => void;
}) {
  const area = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  /** The box while it's being drawn, moved or resized, before the AI is asked. */
  const [draft, setDraft] = useState<Focus | null>(null);
  const box = draft ?? focus;

  const pointAt = (event: PointerEvent) => {
    const rect = area.current!.getBoundingClientRect();
    return {
      rect,
      point: {
        x: clamp((event.clientX - rect.left) / rect.width, 0, 1),
        y: clamp((event.clientY - rect.top) / rect.height, 0, 1),
      },
    };
  };

  const begin = (event: PointerEvent<HTMLDivElement>) => {
    if (busy || event.button !== 0) return;
    const { point } = pointAt(event);
    const start = { x: event.clientX, y: event.clientY };
    const corner = (event.target as HTMLElement).dataset.corner as Corner | undefined;
    if (box && corner) {
      // The corner opposite the one being pulled stays put.
      const anchor = {
        x: corner.endsWith("w") ? box.x + box.width : box.x,
        y: corner.startsWith("n") ? box.y + box.height : box.y,
      };
      drag.current = { kind: "corner", anchor, start };
    } else if (
      box &&
      point.x >= box.x &&
      point.x <= box.x + box.width &&
      point.y >= box.y &&
      point.y <= box.y + box.height
    ) {
      drag.current = { kind: "move", grab: point, box, start };
    } else {
      drag.current = { kind: "draw", from: point, start };
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  const follow = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current) return;
    const { rect, point } = pointAt(event);
    if (current.kind === "move") {
      const { box: moving, grab } = current;
      setDraft({
        ...moving,
        x: clamp(moving.x + point.x - grab.x, 0, 1 - moving.width),
        y: clamp(moving.y + point.y - grab.y, 0, 1 - moving.height),
      });
    } else {
      setDraft(between(current.kind === "draw" ? current.from : current.anchor, point, rect));
    }
  };

  const finish = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current) return;
    drag.current = null;
    const { rect, point } = pointAt(event);
    const moved = Math.hypot(event.clientX - current.start.x, event.clientY - current.start.y);
    setDraft(null);
    if (moved < TAP_PX) {
      // A tap inside the box leaves it alone; anywhere else puts a square there.
      if (current.kind === "draw") onTap(squareAt(point, rect));
      return;
    }
    if (current.kind === "move") {
      const { box: moving, grab } = current;
      onTap({
        ...moving,
        x: clamp(moving.x + point.x - grab.x, 0, 1 - moving.width),
        y: clamp(moving.y + point.y - grab.y, 0, 1 - moving.height),
      });
    } else {
      onTap(between(current.kind === "draw" ? current.from : current.anchor, point, rect));
    }
  };

  const cancel = () => {
    drag.current = null;
    setDraft(null);
  };

  // Enter looks at the middle, or again after a change. Arrows move the box; with Shift
  // they make it bigger or smaller.
  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (busy) return;
    const rect = area.current!.getBoundingClientRect();
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onTap(box ?? squareAt({ x: 0.5, y: 0.5 }, rect));
      setDraft(null);
      return;
    }
    if (event.key === "Escape" && draft) {
      setDraft(null);
      return;
    }
    const arrows: Record<string, Point> = {
      ArrowLeft: { x: -1, y: 0 },
      ArrowRight: { x: 1, y: 0 },
      ArrowUp: { x: 0, y: -1 },
      ArrowDown: { x: 0, y: 1 },
    };
    const arrow = arrows[event.key];
    if (!arrow) return;
    event.preventDefault();
    const from = box ?? squareAt({ x: 0.5, y: 0.5 }, rect);
    if (event.shiftKey) {
      const width = clamp(from.width + arrow.x * STEP, MIN_PX / rect.width, 1 - from.x);
      const height = clamp(from.height - arrow.y * STEP, MIN_PX / rect.height, 1 - from.y);
      setDraft({ ...from, width, height });
    } else {
      setDraft({
        ...from,
        x: clamp(from.x + arrow.x * STEP, 0, 1 - from.width),
        y: clamp(from.y + arrow.y * STEP, 0, 1 - from.height),
      });
    }
  };

  return (
    <div>
      <div
        ref={area}
        data-photo-box
        role="application"
        tabIndex={busy ? -1 : 0}
        aria-label="Your photo. Tap the animal or plant, or draw a box around it, and the AI will look only there. With the keyboard: Enter looks at the middle, the arrow keys move the box, Shift and the arrow keys change its size, then Enter looks again."
        aria-disabled={busy || undefined}
        onPointerDown={begin}
        onPointerMove={follow}
        onPointerUp={finish}
        onPointerCancel={cancel}
        onLostPointerCapture={() => drag.current && cancel()}
        onKeyDown={onKey}
        className={`relative mx-auto block w-fit max-w-full touch-manipulation overflow-hidden rounded-photo bg-mist select-none focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-primary ${busy ? "cursor-progress" : "cursor-crosshair"}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- a local preview, not a served image */}
        <img
          src={src}
          alt=""
          draggable={false}
          className="pointer-events-none max-h-[72dvh] w-auto max-w-full"
        />
        {box && (
          <span
            aria-hidden="true"
            className={`absolute rounded-[4px] border-3 border-white shadow-[0_0_0_2px_rgb(0_0_0/0.55),0_0_0_100vmax_rgb(0_0_0/0.4)] ${busy ? "" : "cursor-move"}`}
            style={{
              left: `${box.x * 100}%`,
              top: `${box.y * 100}%`,
              width: `${box.width * 100}%`,
              height: `${box.height * 100}%`,
            }}
          >
            {!busy &&
              CORNERS.map(({ corner, className }) => (
                // Big enough to grab with a thumb; the white dot is what shows. A drag that
                // starts here pulls the corner instead of scrolling the page.
                <span
                  key={corner}
                  data-corner={corner}
                  className={`absolute grid size-10 touch-none place-items-center ${className}`}
                >
                  <span className="pointer-events-none size-3.5 rounded-full border-2 border-white bg-primary shadow-[0_0_0_1px_rgb(0_0_0/0.5)]" />
                </span>
              ))}
          </span>
        )}
      </div>
      <p className="mt-3 text-[0.95rem] text-soft">
        {focus ? (
          <>
            Looking only inside the box. Pull its corners to change it, or tap somewhere else to
            move it.{" "}
            <button type="button" className="text-link" onClick={onWhole} disabled={busy}>
              Use the whole photo
            </button>
          </>
        ) : (
          hint &&
          "Is it small or off to one side? Tap it and the AI will look closer. Then pull the box’s corners to fit."
        )}
      </p>
    </div>
  );
}
