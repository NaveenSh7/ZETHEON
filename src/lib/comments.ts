/** How comments are written and shown. Shared by the sighting page and the server. */

export const COMMENT_MAX = 2000;

/** @username, with the same letters signing up allows. Not part of an email address. */
const MENTION = /(^|[^a-z0-9_@.])@([a-z0-9_]{3,24})(?![a-z0-9_])/gi;

export type CommentPart = { text: string } | { mention: string; text: string };

/** Splits a comment into plain text and @mentions, so mentions can link to profiles. */
export function commentParts(body: string): CommentPart[] {
  const parts: CommentPart[] = [];
  let last = 0;
  for (const match of body.matchAll(MENTION)) {
    const start = match.index + match[1].length;
    const end = start + 1 + match[2].length;
    if (start > last) parts.push({ text: body.slice(last, start) });
    parts.push({ mention: match[2].toLowerCase(), text: body.slice(start, end) });
    last = end;
  }
  if (last < body.length) parts.push({ text: body.slice(last) });
  return parts;
}

/** The usernames a comment mentions, lowercased, each once. */
export function mentionsIn(body: string) {
  return [
    ...new Set(commentParts(body).flatMap((part) => ("mention" in part ? [part.mention] : []))),
  ];
}

const LINES = 6;
const LETTERS = 300;

/**
 * Long comments start cut short, with a “more” button, as on Instagram. Returns the
 * shortened text, or null when the comment is short enough to show whole.
 */
export function shortenComment(body: string): string | null {
  const lines = body.split("\n");
  let cut = lines.length > LINES ? lines.slice(0, LINES - 1).join("\n") : body;
  if (cut.length > LETTERS) {
    cut = cut.slice(0, LETTERS - 40);
    const space = cut.lastIndexOf(" ");
    if (space > LETTERS / 2) cut = cut.slice(0, space);
  }
  return cut === body ? null : cut.trimEnd();
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const ZONE = "Asia/Kolkata";

const yearOf = (time: number) =>
  new Intl.DateTimeFormat("en-IN", { year: "numeric", timeZone: ZONE }).format(time);

/**
 * How long ago, short for the page (“5m”, “2h”, “3d”, “1w”) and in words for screen
 * readers. After a few weeks it becomes the date.
 */
export function timeAgo(then: Date, now: number): { short: string; long: string } {
  const gap = Math.max(0, now - then.getTime());
  const unit = (size: number, letter: string, word: string) => {
    const count = Math.floor(gap / size);
    return { short: `${count}${letter}`, long: `${count} ${word}${count === 1 ? "" : "s"} ago` };
  };
  if (gap < MINUTE) return { short: "now", long: "just now" };
  if (gap < HOUR) return unit(MINUTE, "m", "minute");
  if (gap < DAY) return unit(HOUR, "h", "hour");
  if (gap < WEEK) return unit(DAY, "d", "day");
  if (gap < 5 * WEEK) return unit(WEEK, "w", "week");
  const date = then.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: yearOf(then.getTime()) === yearOf(now) ? undefined : "numeric",
    timeZone: ZONE,
  });
  return { short: date, long: date };
}

/** For the tooltip on the time: “24 December 2026, 3:05 pm”. */
export function fullTime(then: Date) {
  return then.toLocaleString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: ZONE,
  });
}
