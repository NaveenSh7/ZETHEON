"use client";

import Link from "next/link";
import {
  Fragment,
  useEffect,
  useId,
  useMemo,
  useOptimistic,
  useRef,
  useState,
  useTransition,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Avatar } from "@/components/avatar";
import { CommentIcon } from "@/components/icons";
import { SHAPE } from "@/components/like-button";
import { COMMENT_MAX, commentParts, shortenComment } from "@/lib/comments";
import { plural } from "@/lib/records";
import type { CommentResult } from "@/server/actions";

export type CommentAuthor = {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
};

export type CommentView = {
  id: string;
  body: string;
  author: CommentAuthor;
  /** ISO time, for the time element. */
  at: string;
  ago: { short: string; long: string };
  /** For the tooltip on the time. */
  fullTime: string;
  /** Written by the person who shared the sighting, or wrote the post. */
  byOwner: boolean;
  canDelete: boolean;
  /** Shown straight away while it is being saved. */
  pending?: boolean;
};

export type ThreadView = CommentView & { replies: CommentView[] };

type Change = { add: CommentView; thread: string | null } | { remove: string };

function apply(threads: ThreadView[], change: Change): ThreadView[] {
  if ("remove" in change) {
    return threads
      .filter((thread) => thread.id !== change.remove)
      .map((thread) => ({
        ...thread,
        replies: thread.replies.filter((reply) => reply.id !== change.remove),
      }));
  }
  if (change.thread === null) return [{ ...change.add, replies: [] }, ...threads];
  return threads.map((thread) =>
    thread.id === change.thread ? { ...thread, replies: [...thread.replies, change.add] } : thread,
  );
}

const FIRST_SHOWN = 10;
const MORE_SHOWN = 20;
const COMMENT_BOX = "comment-box";

/** Beside the like button: how many comments, and a quick way to the comment box. */
export function CommentsButton({ count }: { count: number }) {
  return (
    <a
      href="#comments"
      className={`${SHAPE} border-line hover:border-edge hover:bg-mist`}
      onClick={(event) => {
        const box = document.getElementById(COMMENT_BOX);
        if (!box) return;
        event.preventDefault();
        box.focus({ preventScroll: true });
        box.scrollIntoView({
          block: "center",
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        });
      }}
    >
      <CommentIcon className="size-5" />
      {plural(count, "comment")}
    </a>
  );
}

/** Why someone can't comment here, shown in place of the comment box. */
export type CommentGate = {
  note: ReactNode;
  /** Where Reply leads instead, such as the login page. Without it there's no Reply. */
  href?: string;
};

/**
 * Comments on a sighting or a post, newest first, each with its replies one level below,
 * as on Instagram. New comments show straight away and are saved in the background.
 */
export function CommentSection({
  ownerId,
  ownerLabel,
  threads,
  viewer,
  known,
  gate,
  send,
  erase,
}: {
  /** Who shared the sighting or wrote the post. Their comments are marked. */
  ownerId: string | null;
  ownerLabel: string;
  threads: ThreadView[];
  viewer: CommentAuthor | null;
  /** Usernames that exist, so @mentions of them link to profiles. */
  known: string[];
  /** Set when the viewer can't comment. Existing comments can still be deleted. */
  gate: CommentGate | null;
  send: (body: string, replyTo: string | null) => Promise<CommentResult>;
  erase: (id: string) => Promise<CommentResult>;
}) {
  const [shown, change] = useOptimistic(threads, apply);
  const [limit, setLimit] = useState(FIRST_SHOWN);
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const [replying, setReplying] = useState<{ thread: string; to: CommentView } | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const heading = useRef<HTMLHeadingElement>(null);
  const drafts = useRef(0);
  const people = useMemo(() => new Set(known), [known]);
  const total = shown.reduce((sum, thread) => sum + 1 + thread.replies.length, 0);

  /** Called inside the composer's transition, so the comment can show before it's saved. */
  function post(body: string, thread: string | null): Promise<CommentResult> {
    if (!viewer || gate) return Promise.resolve({ ok: false, error: "You can’t comment here." });
    drafts.current += 1;
    change({
      thread,
      add: {
        id: `draft-${drafts.current}`,
        body,
        author: viewer,
        at: new Date().toISOString(),
        ago: { short: "now", long: "just now" },
        fullTime: "",
        byOwner: viewer.id === ownerId,
        canDelete: false,
        pending: true,
      },
    });
    return send(body, thread);
  }

  function remove(id: string) {
    setConfirming(null);
    setProblem(null);
    startTransition(async () => {
      change({ remove: id });
      const result = await erase(id);
      if (!result.ok) setProblem(result.error);
    });
    // The comment, and the button that was focused, are about to go.
    heading.current?.focus({ preventScroll: true });
  }

  function startReply(thread: ThreadView, to: CommentView) {
    setOpen((current) => new Set(current).add(thread.id));
    setReplying({ thread: thread.id, to });
    setConfirming(null);
  }

  function toggle(thread: string) {
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(thread)) next.add(thread);
      return next;
    });
  }

  const item = (comment: CommentView, thread: ThreadView) => (
    <Comment
      comment={comment}
      people={people}
      replies={comment.id === thread.id ? thread.replies.length : 0}
      ownerLabel={ownerLabel}
      reply={gate ? (gate.href ?? null) : () => startReply(thread, comment)}
      confirming={confirming === comment.id}
      onConfirm={(on) => setConfirming(on ? comment.id : null)}
      onDelete={() => remove(comment.id)}
    />
  );

  return (
    <section id="comments" className="scroll-mt-24">
      <h2
        id="comments-heading"
        ref={heading}
        tabIndex={-1}
        className="type-wide text-2xl sm:text-3xl"
      >
        {total === 0 ? "Comments" : plural(total, "comment")}
      </h2>

      <div className="mt-5 max-w-2xl">
        {gate || !viewer ? (
          <div className="text-soft">{gate?.note}</div>
        ) : (
          <Composer
            id={COMMENT_BOX}
            viewer={viewer}
            label="Add a comment"
            placeholder="Add a comment…"
            onPost={(body) => post(body, null)}
          />
        )}
      </div>

      {problem && (
        <p role="alert" className="mt-4 max-w-2xl font-medium text-alert">
          {problem}
        </p>
      )}

      {shown.length === 0 ? (
        <p className="mt-6 text-soft">
          No comments yet.{viewer && !gate ? " Start the conversation." : ""}
        </p>
      ) : (
        <ul className="mt-7 max-w-2xl space-y-6">
          {shown.slice(0, limit).map((thread) => {
            const count = thread.replies.length;
            const expanded = open.has(thread.id);
            return (
              <li key={thread.id}>
                {item(thread, thread)}
                {count > 0 && (
                  <div className="mt-3 pl-12">
                    <button
                      type="button"
                      aria-expanded={expanded}
                      onClick={() => toggle(thread.id)}
                      className="flex items-center gap-3 py-1 text-[0.95rem] font-semibold text-soft hover:text-ink"
                    >
                      <span aria-hidden="true" className="h-px w-7 bg-current" />
                      {expanded ? "Hide replies" : `View ${plural(count, "reply", "replies")}`}
                    </button>
                    {expanded && (
                      <ul className="mt-3 space-y-5">
                        {thread.replies.map((reply) => (
                          <li key={reply.id}>{item(reply, thread)}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
                {viewer && !gate && replying?.thread === thread.id && (
                  <div className="mt-4 pl-12">
                    <Composer
                      key={replying.to.id}
                      id={`reply-${thread.id}`}
                      viewer={viewer}
                      label={`Reply to ${replying.to.author.displayName}`}
                      placeholder={`Reply to ${replying.to.author.displayName}…`}
                      initial={
                        replying.to.author.id === viewer.id
                          ? ""
                          : `@${replying.to.author.username} `
                      }
                      autoFocus
                      onPost={(body) => post(body, thread.id)}
                      onDone={() => setReplying(null)}
                      onCancel={() => setReplying(null)}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {shown.length > limit && (
        <button
          type="button"
          className="button-quiet mt-6"
          onClick={() => setLimit(limit + MORE_SHOWN)}
        >
          View more comments
        </button>
      )}
    </section>
  );
}

function Comment({
  comment,
  people,
  replies,
  ownerLabel,
  reply,
  confirming,
  onConfirm,
  onDelete,
}: {
  comment: CommentView;
  people: ReadonlySet<string>;
  /** How many replies go with it, when it starts a thread. */
  replies: number;
  ownerLabel: string;
  /** Opens a reply box, or the login page for visitors. Null when comments are closed. */
  reply: (() => void) | string | null;
  confirming: boolean;
  onConfirm: (on: boolean) => void;
  onDelete: () => void;
}) {
  const [whole, setWhole] = useState(false);
  const ask = useRef<HTMLButtonElement>(null);
  const short = whole ? null : shortenComment(comment.body);
  const name = comment.author.displayName;
  const profile = `/people/${comment.author.username}`;
  const action = "font-semibold hover:text-ink";

  return (
    <div className={`flex gap-3 ${comment.pending ? "opacity-60" : ""}`}>
      <Link href={profile} tabIndex={-1} aria-hidden="true" className="shrink-0">
        <Avatar name={name} url={comment.author.avatarUrl} size="md" />
      </Link>
      <div className="min-w-0 flex-1">
        <p className="break-words whitespace-pre-line">
          <Link href={profile} className="font-semibold hover:underline">
            {name}
          </Link>
          {comment.byOwner && (
            <span className="ml-1.5 inline-block rounded-full bg-mist px-2 py-0.5 align-[0.1em] text-[0.8rem] leading-tight font-medium text-soft">
              {ownerLabel}
            </span>
          )}{" "}
          <Body text={short ?? comment.body} people={people} />
          {short && (
            <>
              …{" "}
              <button
                type="button"
                onClick={() => setWhole(true)}
                className="font-medium text-soft hover:text-ink"
              >
                more
              </button>
            </>
          )}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.9rem] text-soft">
          {comment.pending ? (
            <span>Posting…</span>
          ) : (
            <>
              <time dateTime={comment.at} title={comment.fullTime}>
                <span aria-hidden="true">{comment.ago.short}</span>
                <span className="sr-only">{comment.ago.long}</span>
              </time>
              {reply === null ? null : typeof reply === "string" ? (
                <Link href={reply} className={action}>
                  Reply
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={reply}
                  aria-label={`Reply to ${name}`}
                  className={action}
                >
                  Reply
                </button>
              )}
              {comment.canDelete && (
                <button
                  ref={ask}
                  type="button"
                  aria-expanded={confirming}
                  aria-label={`Delete ${name}’s comment`}
                  onClick={() => onConfirm(!confirming)}
                  className="font-semibold hover:text-alert"
                >
                  Delete
                </button>
              )}
            </>
          )}
        </div>
        {confirming && (
          <ConfirmDelete
            replies={replies}
            onDelete={onDelete}
            onCancel={() => {
              onConfirm(false);
              ask.current?.focus();
            }}
          />
        )}
      </div>
    </div>
  );
}

function ConfirmDelete({
  replies,
  onDelete,
  onCancel,
}: {
  replies: number;
  onDelete: () => void;
  onCancel: () => void;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => cancel.current?.focus(), []);
  return (
    <div
      role="group"
      aria-label="Delete comment"
      className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-control bg-alert-pale px-3 py-2.5"
      onKeyDown={(event) => event.key === "Escape" && onCancel()}
    >
      <p className="font-medium">
        {replies > 0
          ? `Delete this comment and its ${plural(replies, "reply", "replies")}?`
          : "Delete this comment?"}
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onDelete}
          className="rounded-control bg-alert px-3 py-2 leading-none font-semibold text-on-alert hover:bg-alert-strong"
        >
          Delete
        </button>
        <button
          ref={cancel}
          type="button"
          onClick={onCancel}
          className="rounded-control border border-line bg-raised px-3 py-2 leading-none font-medium hover:border-ink"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

/** The comment's words, with @mentions of real people linking to their profiles. */
function Body({ text, people }: { text: string; people: ReadonlySet<string> }) {
  return (
    <>
      {commentParts(text).map((part, index) =>
        "mention" in part && people.has(part.mention) ? (
          <Link
            key={index}
            href={`/people/${part.mention}`}
            className="font-medium text-primary hover:underline"
          >
            {part.text}
          </Link>
        ) : (
          <Fragment key={index}>{part.text}</Fragment>
        ),
      )}
    </>
  );
}

function Composer({
  id,
  viewer,
  label,
  placeholder,
  initial = "",
  autoFocus = false,
  onPost,
  onDone,
  onCancel,
}: {
  id: string;
  viewer: CommentAuthor;
  label: string;
  placeholder: string;
  initial?: string;
  autoFocus?: boolean;
  onPost: (body: string) => Promise<CommentResult>;
  onDone?: () => void;
  onCancel?: () => void;
}) {
  const [text, setText] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const box = useRef<HTMLTextAreaElement>(null);
  const errorId = useId();
  const left = COMMENT_MAX - text.length;

  // A reply box opens with the cursor after the @name.
  useEffect(() => {
    const field = box.current;
    if (!autoFocus || !field) return;
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  }, [autoFocus]);

  function send(event?: FormEvent) {
    event?.preventDefault();
    const body = text.trim();
    if (!body || pending) return;
    setText("");
    setError(null);
    startTransition(async () => {
      const result = await onPost(body);
      if (result.ok) {
        onDone?.();
      } else {
        setError(result.error);
        setText(body);
      }
    });
  }

  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Escape" && onCancel) {
      event.preventDefault();
      onCancel();
      return;
    }
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    // On phones Enter starts a new line, and the Post button sends.
    if (!matchMedia("(pointer: fine)").matches) return;
    event.preventDefault();
    send();
  }

  return (
    <form onSubmit={send} className="flex items-start gap-3">
      {/* Replies are already indented, so on phones their box takes the whole width. */}
      <Avatar
        name={viewer.displayName}
        url={viewer.avatarUrl}
        size="md"
        className={onCancel ? "max-sm:hidden" : ""}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-end gap-1 rounded-control border border-edge bg-raised py-1 pr-1 pl-3 focus-within:shadow-[0_0_0_2px_var(--focus-ring)] focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-spark has-aria-invalid:border-alert">
          <label htmlFor={id} className="sr-only">
            {label}
          </label>
          <textarea
            id={id}
            ref={box}
            rows={1}
            value={text}
            maxLength={COMMENT_MAX}
            placeholder={placeholder}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={keyDown}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            className="max-h-48 min-w-0 flex-1 resize-none bg-transparent py-1.5 leading-6 text-ink field-sizing-content placeholder:text-soft focus-visible:shadow-none focus-visible:outline-none"
          />
          <button
            type="submit"
            disabled={pending || text.trim() === ""}
            className="rounded-control px-3 py-1.5 font-semibold text-primary hover:bg-mist disabled:cursor-default disabled:text-soft disabled:opacity-60 disabled:hover:bg-transparent"
          >
            {pending ? "Posting" : "Post"}
          </button>
        </div>
        {(onCancel || left <= 200) && (
          <div className="mt-1 flex flex-wrap items-center gap-x-4 text-[0.9rem] text-soft">
            {onCancel && (
              <button type="button" onClick={onCancel} className="font-semibold hover:text-ink">
                Cancel
              </button>
            )}
            {left <= 200 && <p>{plural(left, "character")} left</p>}
          </div>
        )}
        {error && (
          <p id={errorId} role="alert" className="mt-1.5 font-medium text-alert">
            {error}
          </p>
        )}
      </div>
    </form>
  );
}
