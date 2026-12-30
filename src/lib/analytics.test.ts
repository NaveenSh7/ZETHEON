import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addDays,
  cleanPath,
  daysFrom,
  deviceFrom,
  formatBytes,
  isBot,
  niceCeiling,
  pageSection,
  parsePeriod,
  percent,
  sourceFrom,
  sourceLabel,
} from "./analytics";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const ANDROID_PHONE =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const ANDROID_TABLET =
  "Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15";
const WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0";

test("phones, tablets and computers are told apart", () => {
  assert.equal(deviceFrom(IPHONE), "phone");
  assert.equal(deviceFrom(ANDROID_PHONE), "phone");
  assert.equal(deviceFrom(ANDROID_TABLET), "tablet");
  assert.equal(deviceFrom(MAC), "computer");
  assert.equal(deviceFrom(MAC, true), "tablet", "an iPad describes itself as a Mac");
  assert.equal(deviceFrom(WINDOWS), "computer");
});

test("bots and scripts aren't counted, browsers are", () => {
  assert.equal(
    isBot("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"),
    true,
  );
  assert.equal(isBot("Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/131.0 Safari/537.36"), true);
  assert.equal(isBot("WhatsApp/2.24 preview"), true);
  assert.equal(isBot("curl/8.5.0"), true);
  assert.equal(isBot(""), true);
  for (const browser of [IPHONE, ANDROID_PHONE, MAC, WINDOWS]) assert.equal(isBot(browser), false);
});

test("only pages are counted, without their queries", () => {
  assert.equal(cleanPath("/species/tiger?from=map#photos"), "/species/tiger");
  assert.equal(cleanPath("/map/"), "/map");
  assert.equal(cleanPath("/"), "/");
  assert.equal(cleanPath("/admin/analytics"), null);
  assert.equal(cleanPath("/api/seen"), null);
  assert.equal(cleanPath("//evil.example"), null);
  assert.equal(cleanPath("https://zetheon.in/"), null);
  assert.equal(cleanPath(42), null);
  assert.equal(cleanPath(`/${"a".repeat(300)}`), null);
});

test("where a visit came from", () => {
  assert.equal(sourceFrom("https://www.google.com/", "zetheon.in"), "google.com");
  assert.equal(sourceFrom("", "zetheon.in"), "");
  assert.equal(sourceFrom("https://zetheon.in/map", "zetheon.in"), null, "from Zetheon itself");
  assert.equal(sourceFrom("https://www.zetheon.in/", "zetheon.in"), null);
  assert.equal(sourceFrom("http://localhost:3000/", "localhost:3000"), null);
  assert.equal(sourceFrom("not a link", "zetheon.in"), "");
  assert.equal(sourceLabel("google.co.in"), "Google");
  assert.equal(sourceLabel("com.google.android.googlequicksearchbox"), "Google");
  assert.equal(sourceLabel("mail.google.com"), "Email");
  assert.equal(sourceLabel("l.instagram.com"), "Instagram");
  assert.equal(sourceLabel("web.whatsapp.com"), "WhatsApp");
  assert.equal(sourceLabel("t.co"), "X (Twitter)");
  assert.equal(sourceLabel("example.org"), "example.org");
  assert.equal(sourceLabel(""), "Typed, bookmarked or from an app");
});

test("pages are grouped by kind", () => {
  assert.equal(pageSection("/"), "Home");
  assert.equal(pageSection("/species/tiger"), "A species");
  assert.equal(pageSection("/species"), "Species list");
  assert.equal(pageSection("/sightings/new"), "Share a sighting");
  assert.equal(pageSection("/sightings/abc-123"), "A sighting");
  assert.equal(pageSection("/communities/birders/posts/1"), "Communities");
  assert.equal(pageSection("/something-new"), "Other pages");
});

test("days, sizes, scales and shares", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.deepEqual(daysFrom("2026-12-30", "2027-01-01"), [
    "2026-12-30",
    "2026-12-31",
    "2027-01-01",
  ]);
  assert.equal(formatBytes(512), "512 bytes");
  assert.equal(formatBytes(13_200_000), "13.2 MB");
  assert.equal(formatBytes(41_000_000_000), "41 GB");
  assert.equal(niceCeiling(0), 1);
  assert.equal(niceCeiling(7), 10);
  assert.equal(niceCeiling(120), 200);
  assert.equal(niceCeiling(240), 250);
  assert.equal(niceCeiling(1000), 1000);
  assert.equal(percent(1, 3), "33%");
  assert.equal(percent(1, 500), "under 1%");
  assert.equal(percent(0, 0), "0%");
  assert.equal(parsePeriod("7"), 7);
  assert.equal(parsePeriod("365"), 30);
  assert.equal(parsePeriod(undefined), 30);
});
