"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { HiddenIcon } from "@/components/icons";
import { deletePost, setPostHidden } from "@/server/community-actions";

function Submit({ idle, busy, className }: { idle: string; busy: string; className: string }) {
  const { pending } = useFormStatus();
  return (
    <button className={className} disabled={pending}>
      {pending ? busy : idle}
    </button>
  );
}

/** For the community's creator: hide a post from everyone else, or show it again. */
export function HidePostButton({ id, hidden }: { id: string; hidden: boolean }) {
  return (
    <form action={setPostHidden}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="hide" value={hidden ? "0" : "1"} />
      <Submit
        idle={hidden ? "Show post again" : "Hide post"}
        busy={hidden ? "Showing" : "Hiding"}
        className="button-quiet"
      />
    </form>
  );
}

/** For the person who wrote the post. Asks first, since it can't be undone. */
export function DeletePostButton({ id, then }: { id: string; then?: string }) {
  const [asking, setAsking] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (asking) cancel.current?.focus();
  }, [asking]);

  if (!asking) {
    return (
      <button type="button" className="button-quiet" onClick={() => setAsking(true)}>
        Delete post
      </button>
    );
  }
  return (
    <div role="group" aria-label="Delete post" className="flex flex-wrap items-center gap-2">
      <p className="w-full text-[0.95rem]">Delete this post and its comments for good?</p>
      <form action={deletePost}>
        <input type="hidden" name="id" value={id} />
        {then && <input type="hidden" name="then" value={then} />}
        <Submit
          idle="Delete"
          busy="Deleting"
          className="button-quiet border-alert text-alert hover:border-alert"
        />
      </form>
      <button ref={cancel} type="button" className="button-quiet" onClick={() => setAsking(false)}>
        Cancel
      </button>
    </div>
  );
}

/** Marks a post only its writer and the community's creator can still see. */
export function HiddenPostTag() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-alert-pale px-2.5 py-1 text-[0.85rem] leading-none font-semibold text-alert">
      <HiddenIcon className="size-4" />
      Hidden
    </span>
  );
}
