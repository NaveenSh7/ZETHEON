"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useFormStatus } from "react-dom";
import { ShareIcon } from "@/components/icons";
import { changeInviteLink, joinCommunity, leaveCommunity } from "@/server/community-actions";

function Submit({ idle, busy, className }: { idle: string; busy: string; className: string }) {
  const { pending } = useFormStatus();
  return (
    <button className={className} disabled={pending}>
      {pending ? busy : idle}
    </button>
  );
}

/** Joins straight away. Visitors who aren't logged in go to the login page first. */
export function JoinButton({ slug, invite }: { slug: string; invite?: string }) {
  return (
    <form action={joinCommunity}>
      <input type="hidden" name="slug" value={slug} />
      {invite && <input type="hidden" name="invite" value={invite} />}
      <Submit idle="Join" busy="Joining" className="button-primary" />
    </form>
  );
}

/** Leaving a private community asks first, since coming back needs a new invite. */
export function LeaveButton({ slug, isPrivate }: { slug: string; isPrivate: boolean }) {
  const [asking, setAsking] = useState(false);
  const stay = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (asking) stay.current?.focus();
  }, [asking]);

  const leave = (
    <form action={leaveCommunity}>
      <input type="hidden" name="slug" value={slug} />
      <Submit idle="Leave" busy="Leaving" className="button-quiet" />
    </form>
  );
  if (!isPrivate) return leave;
  if (!asking) {
    return (
      <button type="button" className="button-quiet" onClick={() => setAsking(true)}>
        Leave
      </button>
    );
  }
  return (
    <div
      role="group"
      aria-label="Leave this community"
      className="flex flex-wrap items-center gap-2"
    >
      <p className="w-full text-[0.95rem]">
        It’s private, so you’ll need a new invite to come back.
      </p>
      {leave}
      <button ref={stay} type="button" className="button-quiet" onClick={() => setAsking(false)}>
        Stay
      </button>
    </div>
  );
}

const noChange = () => () => {};

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Opens the phone's share sheet, or copies the link where there isn't one. */
export function ShareButton({ path, title }: { path: string; title: string }) {
  const [said, setSaid] = useState("");
  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(""), 2500);
    return () => clearTimeout(timer);
  }, [said]);

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        className="button-quiet gap-2"
        onClick={async () => {
          const url = new URL(path, location.origin).toString();
          if (navigator.share && matchMedia("(pointer: coarse)").matches) {
            try {
              await navigator.share({ title, url });
              return;
            } catch (error) {
              if ((error as Error).name === "AbortError") return;
            }
          }
          setSaid((await copy(url)) ? "Link copied" : "Couldn’t copy. Copy the address bar.");
        }}
      >
        <ShareIcon className="size-5" />
        Share
      </button>
      <span role="status" className="text-[0.95rem] font-medium text-primary">
        {said}
      </span>
    </span>
  );
}

/**
 * The creator's invite link for a private community, with a way to stop the old one.
 * Give it the link as its key, so it starts afresh when a new link is made.
 */
export function InviteLink({ id, path }: { id: string; path: string }) {
  const origin = useSyncExternalStore(
    noChange,
    () => location.origin,
    () => "",
  );
  const url = `${origin}${path}`;
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <input
          readOnly
          value={url}
          aria-label="Invite link"
          className="field min-w-0 flex-1 text-[0.9rem]"
          onFocus={(event) => event.currentTarget.select()}
        />
        <button
          type="button"
          className="button-primary shrink-0"
          onClick={async () => setCopied(await copy(url))}
        >
          Copy
        </button>
      </div>
      <p role="status" className="text-[0.95rem] font-medium text-primary empty:hidden">
        {copied ? "Invite link copied. Send it to the people you want to invite." : ""}
      </p>
      {confirming ? (
        <div role="group" aria-label="Make a new invite link" className="space-y-2">
          <p className="text-[0.95rem]">
            The old link will stop working. People who already joined stay members.
          </p>
          <div className="flex gap-2">
            <form action={changeInviteLink} onSubmit={() => setCopied(false)}>
              <input type="hidden" name="id" value={id} />
              <Submit idle="Make a new link" busy="Making" className="button-quiet" />
            </form>
            <button type="button" className="button-quiet" onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="text-[0.95rem] font-medium text-soft underline underline-offset-4 hover:text-ink"
          onClick={() => setConfirming(true)}
        >
          Make a new link
        </button>
      )}
    </div>
  );
}
