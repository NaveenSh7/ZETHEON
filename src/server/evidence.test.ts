import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import sharp from "sharp";

const file = path.join(tmpdir(), `zetheon-test-${process.pid}.db`);
process.env.DATABASE_URL = `file:${file}`;

const blank = () =>
  sharp({ create: { width: 40, height: 30, channels: 3, background: "#3a6b35" } }).jpeg();
const gps = (lat: string, latRef: string, lng: string, lngRef: string) => ({
  IFD3: {
    GPSLatitudeRef: latRef,
    GPSLatitude: lat,
    GPSLongitudeRef: lngRef,
    GPSLongitude: lng,
  },
});
const taken = (date: string) => ({ IFD2: { DateTimeOriginal: date } });

let evidence: typeof import("./evidence");
before(async () => {
  const { migrate } = await import("drizzle-orm/libsql/migrator");
  const { db } = await import("./db");
  await migrate(db, { migrationsFolder: "./drizzle" });
  evidence = await import("./evidence");
});
after(() => {
  for (const suffix of ["", "-wal", "-shm"]) {
    try {
      rmSync(file + suffix, { force: true });
    } catch {
      // Windows keeps the file locked until the process ends.
    }
  }
});

test("reads the place and date a camera saved", async () => {
  const photo = await blank()
    .withExif({
      ...gps("9/1 35/1 30/1", "N", "77/1 10/1 12/1", "E"),
      ...taken("2026:03:14 06:20:00"),
    })
    .toBuffer();
  const data = await evidence.readCameraData(photo);
  assert.deepEqual(data, { point: { lat: 9.59167, lng: 77.17 }, date: "2026-03-14", found: true });
  assert.equal(evidence.stateAt(data.point!.lat, data.point!.lng), "Kerala");
});

test("understands places south and west of zero", async () => {
  const photo = await blank()
    .withExif(gps("33/1 51/1 0/1", "S", "70/1 30/1 0/1", "W"))
    .toBuffer();
  const { point } = await evidence.readCameraData(photo);
  assert.deepEqual(point, { lat: -33.85, lng: -70.5 });
  assert.equal(evidence.stateAt(point!.lat, point!.lng), null);
});

test("ignores empty positions and impossible dates", async () => {
  const zeros = await blank()
    .withExif({ ...gps("0/1 0/1 0/1", "N", "0/1 0/1 0/1", "E"), ...taken("2099:01:01 00:00:00") })
    .toBuffer();
  const data = await evidence.readCameraData(zeros);
  assert.equal(data.point, null);
  assert.equal(data.date, null);
  const reset = await blank().withExif(taken("1980:01:01 00:00:00")).toBuffer();
  assert.equal((await evidence.readCameraData(reset)).date, null);
});

test("reads the place and date from XMP when that's where an app kept them", async () => {
  const xmp = `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:exif="http://ns.adobe.com/exif/1.0/"
  exif:GPSLatitude="12,58.2N" exif:GPSLongitude="77,35,24E">
<exif:DateTimeOriginal>2026-11-02T07:45:00+05:30</exif:DateTimeOriginal>
</rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;
  const photo = await blank().withXmp(xmp).toBuffer();
  assert.deepEqual(await evidence.readCameraData(photo), {
    point: { lat: 12.97, lng: 77.59 },
    date: "2026-11-02",
    found: true,
  });
});

test("a photo without camera data has none", async () => {
  assert.deepEqual(await evidence.readCameraData(await blank().toBuffer()), {
    point: null,
    date: null,
    found: false,
  });
});

test("a ticket only works unchanged, for its own photo", async () => {
  const photo = evidence.hashPhoto(Buffer.from("photo"));
  const ticket = await evidence.writeTicket({
    photo,
    ai: [[12, 0.95]],
    place: { evidence: "live", lat: 9.5, lng: 77.1 },
    date: { evidence: "live", value: "2026-12-20" },
  });
  assert.deepEqual((await evidence.readTicket(ticket, photo))?.ai, [[12, 0.95]]);

  assert.equal(await evidence.readTicket(ticket, evidence.hashPhoto(Buffer.from("other"))), null);
  const [body, signature] = ticket.split(".");
  const moved = Buffer.from(
    Buffer.from(body, "base64url").toString().replace("77.1", "72.8"),
  ).toString("base64url");
  assert.equal(await evidence.readTicket(`${moved}.${signature}`, photo), null);
  for (const bad of [null, "", "nonsense", `${body}.`, `${body}.AAAA`]) {
    assert.equal(await evidence.readTicket(bad, photo), null);
  }
});
