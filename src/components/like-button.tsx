"use client";

import Link from "next/link";
import { useOptimistic, useTransition } from "react";
import { plural } from "@/lib/records";
import { setLike } from "@/server/actions";
import { HeartIcon } from "./icons";

/** Shared with the comments button beside it. */
export const SHAPE =
  "inline-flex items-center gap-2 rounded-full border px-4 py-2 font-semibold leading-none";

/**
 * A heart and the number of likes. Logged-out visitors are sent to log in, and a person's
 * own sighting just shows the count.
 */
export function LikeButton({
  sightingId,
  count,
  liked,
  viewer,
}: {
  sightingId: string;
  count: number;
  liked: boolean;
  viewer: "can-like" | "owner" | "logged-out";
}) {
  const [pending, startTransition] = useTransition();
  const [shown, setShown] = useOptimistic({ count, liked });
  const label = plural(shown.count, "like");

  if (viewer === "owner") {
    return (
      <p className={`${SHAPE} border-line text-soft`}>
        <HeartIcon className="size-5" />
        {label}
      </p>
    );
  }
  if (viewer === "logged-out") {
    return (
      <Link
        href={`/login?next=${encodeURIComponent(`/sightings/${sightingId}`)}`}
        className={`${SHAPE} border-line hover:border-edge hover:bg-mist`}
        title="Log in to like this sighting"
      >
        <HeartIcon className="size-5" />
        {label}
      </Link>
    );
  }
  return (
    <button
      type="button"
      aria-pressed={shown.liked}
      aria-label={shown.liked ? `Liked, ${label}` : `Like, ${label}`}
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const next = !shown.liked;
          setShown({ liked: next, count: shown.count + (next ? 1 : -1) });
          await setLike(sightingId, next);
        })
      }
      className={`${SHAPE} transition-colors ${
        shown.liked
          ? "border-alert bg-alert-pale text-alert"
          : "border-line hover:border-edge hover:bg-mist"
      }`}
    >
      <HeartIcon
        className={`size-5 transition-transform motion-reduce:transition-none ${shown.liked ? "scale-110 fill-current" : ""}`}
      />
      {label}
    </button>
  );
}
