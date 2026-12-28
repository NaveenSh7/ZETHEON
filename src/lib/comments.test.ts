import assert from "node:assert/strict";
import { test } from "node:test";
import { commentParts, mentionsIn, shortenComment, timeAgo } from "./comments";

test("@mentions are found, but not inside email addresses", () => {
  assert.deepEqual(commentParts("Nice one @Asha_1, ask bob@example.com or @bob."), [
    { text: "Nice one " },
    { mention: "asha_1", text: "@Asha_1" },
    { text: ", ask bob@example.com or " },
    { mention: "bob", text: "@bob" },
    { text: "." },
  ]);
  assert.deepEqual(mentionsIn("@ravi @ravi @RAVI @ab @x_y_z"), ["ravi", "x_y_z"]);
  assert.deepEqual(commentParts("no mentions here"), [{ text: "no mentions here" }]);
});

test("long comments are cut short, short ones aren't", () => {
  assert.equal(shortenComment("A hornbill!"), null);
  const long = "word ".repeat(100).trim();
  const cut = shortenComment(long)!;
  assert.ok(cut.length <= 260 && cut.length > 150 && long.startsWith(cut) && !cut.endsWith(" "));
  const tall = ["1", "2", "3", "4", "5", "6", "7"].join("\n");
  assert.equal(shortenComment(tall), "1\n2\n3\n4\n5");
  assert.equal(shortenComment("1\n2\n3\n4\n5\n6"), null);
});

test("times read like Instagram's", () => {
  const now = Date.parse("2026-12-24T12:00:00+05:30");
  const ago = (ms: number) => timeAgo(new Date(now - ms), now);
  assert.deepEqual(ago(20_000), { short: "now", long: "just now" });
  assert.deepEqual(ago(60_000), { short: "1m", long: "1 minute ago" });
  assert.deepEqual(ago(5 * 3_600_000), { short: "5h", long: "5 hours ago" });
  assert.deepEqual(ago(3 * 86_400_000), { short: "3d", long: "3 days ago" });
  assert.deepEqual(ago(15 * 86_400_000), { short: "2w", long: "2 weeks ago" });
  assert.equal(timeAgo(new Date("2026-09-03T10:00:00+05:30"), now).short, "3 Sept");
  assert.equal(timeAgo(new Date("2025-09-03T10:00:00+05:30"), now).short, "3 Sept 2025");
  // A clock that's slightly ahead doesn't give negative times.
  assert.equal(ago(-5_000).short, "now");
});
