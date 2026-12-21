/**
 * Collects what the identifier can choose from: every species recorded in India
 * on iNaturalist, plus plants and animals people keep there. Writes
 *
 *   model/species.json                  ids, names and how often each is recorded per state
 *   ../data/seed/india-species.json.gz  a short page for each species
 *
 * Run `python identifier/build-names.py` afterwards. This takes about 45 minutes,
 * because iNaturalist asks for no more than one request a second. Responses are
 * kept in SPECIES_CACHE_DIR, if set, so an interrupted run can pick up again.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";

const API = "https://api.inaturalist.org/v1/";
const INDIA = 6681;
const HUMAN = 43584;
const CACHE = process.env.SPECIES_CACHE_DIR;
const here = import.meta.dirname;

/** iNaturalist's places for each state, under the names Zetheon's map uses. */
const STATES = {
  "Andaman and Nicobar Islands": [13065],
  "Andhra Pradesh": [6810],
  "Arunachal Pradesh": [10787],
  Assam: [7453],
  Bihar: [6894],
  Chandigarh: [10788],
  Chhattisgarh: [7480],
  "Dadra and Nagar Haveli and Daman and Diu": [10789, 10790],
  Delhi: [96901],
  Goa: [10791],
  Gujarat: [6682],
  Haryana: [10797],
  "Himachal Pradesh": [9248],
  "Jammu and Kashmir": [9640],
  Jharkhand: [7066],
  Karnataka: [7043],
  Kerala: [9627],
  Ladakh: [184748],
  Lakshadweep: [10800],
  "Madhya Pradesh": [7745],
  Maharashtra: [6683],
  Manipur: [7461],
  Meghalaya: [7471],
  Mizoram: [10792],
  Nagaland: [7460],
  Odisha: [8907],
  Puducherry: [13066],
  Punjab: [7069],
  Rajasthan: [7215],
  Sikkim: [7454],
  "Tamil Nadu": [6842],
  Telangana: [96902],
  Tripura: [8214],
  "Uttar Pradesh": [7468],
  Uttarakhand: [96903],
  "West Bengal": [7158],
};

/** Kept plants and animals need this many records, which leaves out one-off garden rarities. */
const MIN_KEPT_RECORDS = 4;
/** Chickens are recorded as a subspecies of a wild bird, which nobody would recognise them as. */
const ALSO_INCLUDE = ["Gallus gallus domesticus"];

const OPEN_LICENSES = new Set(["cc0", "cc-by", "cc-by-sa"]);
const IUCN_CODES = new Set(["EX", "EW", "CR", "EN", "VU", "NT", "LC", "DD"]);
const THREATENED = new Set(["CR", "EN", "VU"]);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function get(query) {
  const file = CACHE && path.join(CACHE, `${createHash("sha1").update(query).digest("hex")}.json`);
  if (file && existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  for (let attempt = 1; ; attempt++) {
    await sleep(1050 * attempt ** 2);
    try {
      const response = await fetch(API + query, {
        headers: { "User-Agent": "wildlife-species-list/1.0" },
      });
      if (response.status === 429) await sleep(30_000 * attempt);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = await response.json();
      if (file) {
        mkdirSync(CACHE, { recursive: true });
        writeFileSync(file, JSON.stringify(body));
      }
      return body;
    } catch (error) {
      if (attempt === 7) throw new Error(`${query}: ${error}`);
    }
  }
}

/** Records per species or hybrid, as a Map from taxon id to count. */
async function countRecords(filter) {
  const counts = new Map();
  for (let page = 1; ; page++) {
    const { results } = await get(
      `observations/species_counts?${filter}&per_page=500&page=${page}`,
    );
    for (const { taxon, count } of results) {
      if (taxon.rank === "species" || taxon.rank === "hybrid") counts.set(taxon.id, count);
    }
    if (results.length < 500) return counts;
  }
}

const titleCase = (value) =>
  value
    .split(" ")
    .map((word, index) =>
      index > 0 && ["and", "of", "the"].includes(word)
        ? word
        : word.charAt(0).toUpperCase() + word.slice(1),
    )
    .join(" ");

function plainText(html) {
  if (!html) return null;
  const text = html
    .replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\(\s*[;,]?\s*\)/g, "")
    .replace(/\s+/g, " ")
    .replace(/\s+([.,;])/g, "$1")
    .trim();
  // iNaturalist cuts these off mid-sentence, so stop at the last full one.
  const sentences = text.slice(0, 420).match(/^.*[a-z0-9)]\.(?=\s|$)/);
  return sentences && sentences[0].length > 40 ? sentences[0] : null;
}

function groupOf(taxon) {
  const within = (name) => taxon.ancestors?.some((ancestor) => ancestor.name === name);
  const groups = {
    Aves: "birds",
    Mammalia: "mammals",
    Reptilia: "reptiles",
    Amphibia: "amphibians",
    Actinopterygii: "fish",
    Insecta: "insects",
    Arachnida: "arachnids",
    Mollusca: "molluscs",
    Plantae: "plants",
    Fungi: "fungi",
  };
  if (groups[taxon.iconic_taxon_name]) return groups[taxon.iconic_taxon_name];
  if (within("Elasmobranchii")) return "fish";
  if (["Animalia", "Protozoa", "Chromista"].includes(taxon.iconic_taxon_name)) return "other";
  return null; // Bacteria and viruses.
}

const photoSize = (url, size) =>
  url.replace(/\/(square|small|medium|large|original)\./, `/${size}.`);

function describe(taxon, records) {
  const statuses = (taxon.conservation_statuses ?? []).filter(
    (status) => !status.place || status.place.id === INDIA,
  );
  const code = String(
    statuses.find((s) => !s.place && /IUCN/i.test(s.authority ?? ""))?.status ?? "",
  ).toUpperCase();
  const iucn = IUCN_CODES.has(code) ? code : null;
  const rank = (name) => taxon.ancestors?.find((ancestor) => ancestor.rank === name)?.name ?? null;
  const photo = [taxon.default_photo, ...(taxon.taxon_photos ?? []).map((row) => row.photo)].find(
    (row) => row && OPEN_LICENSES.has(row.license_code) && row.original_dimensions?.width,
  );
  const title = taxon.wikipedia_url?.split("/wiki/")[1];
  return {
    taxonId: taxon.id,
    commonName: taxon.preferred_common_name ? titleCase(taxon.preferred_common_name) : null,
    scientificName: taxon.name,
    group: groupOf(taxon),
    orderName: rank("order"),
    familyName: rank("family"),
    iucn,
    sensitive:
      THREATENED.has(iucn) || statuses.some((s) => ["obscured", "private"].includes(s.geoprivacy)),
    summary: plainText(taxon.wikipedia_summary),
    wikipediaUrl: title
      ? `https://en.wikipedia.org/wiki/${encodeURIComponent(decodeURIComponent(title).replace(/ /g, "_"))}`
      : null,
    records,
    photo: photo
      ? {
          url: photoSize(photo.url ?? photo.square_url, "large"),
          width: photo.original_dimensions.width,
          height: photo.original_dimensions.height,
          credit:
            photo.attribution?.match(/^\(c\) (.+?), (?:some|no|all) rights reserved/i)?.[1] ??
            photo.attribution_name ??
            "iNaturalist user",
          license: photo.license_code,
          sourceUrl: `https://www.inaturalist.org/photos/${photo.id}`,
        }
      : null,
  };
}

const wild = await countRecords(`place_id=${INDIA}&quality_grade=research`);
console.log(`${wild.size} species recorded wild`);
const kept = await countRecords(`place_id=${INDIA}&captive=true`);
const records = new Map(wild);
for (const [id, count] of kept) {
  if (!wild.has(id) && count >= MIN_KEPT_RECORDS && id !== HUMAN) records.set(id, count);
}
for (const name of ALSO_INCLUDE) {
  const { results } = await get(`taxa?q=${encodeURIComponent(name)}&per_page=5`);
  const taxon = results.find((row) => row.name === name);
  const seen = await get(`observations?place_id=${INDIA}&taxon_id=${taxon.id}&per_page=0`);
  records.set(taxon.id, seen.total_results);
}
console.log(`${records.size} with the ones people keep`);

const byState = {};
for (const [state, places] of Object.entries(STATES)) {
  const total = new Map();
  for (const place of places) {
    for (const [id, count] of await countRecords(`place_id=${place}&quality_grade=research`)) {
      total.set(id, (total.get(id) ?? 0) + count);
    }
  }
  byState[state] = total;
  console.log(`${state}: ${total.size} species`);
}

const ids = [...records.keys()];
const pages = [];
for (let i = 0; i < ids.length; i += 30) {
  const { results } = await get(
    `taxa/${ids.slice(i, i + 30).join(",")}?locale=en&preferred_place_id=${INDIA}&per_page=30`,
  );
  for (const taxon of results) pages.push(describe(taxon, records.get(taxon.id)));
  if (i % 3000 === 0) console.log(`Details for ${pages.length} of ${ids.length}`);
}
const species = pages
  .filter((page) => page.group !== null)
  .sort((a, b) => b.records - a.records || a.taxonId - b.taxonId);

const position = new Map(species.map((page, index) => [page.taxonId, index]));
writeFileSync(
  path.join(here, "model", "species.json"),
  JSON.stringify({
    fetched: new Date().toISOString().slice(0, 10),
    // Parallel lists, to keep the file small.
    ids: species.map((page) => page.taxonId),
    names: species.map((page) => page.scientificName),
    common: species.map((page) => page.commonName),
    records: species.map((page) => page.records),
    /** State -> [position in the lists above, records there, ...]. */
    states: Object.fromEntries(
      Object.entries(byState).map(([state, counts]) => [
        state,
        [...counts].flatMap(([id, count]) => (position.has(id) ? [position.get(id), count] : [])),
      ]),
    ),
  }),
);
writeFileSync(
  path.join(here, "..", "data", "seed", "india-species.json.gz"),
  gzipSync(JSON.stringify(species), { level: 9 }),
);
console.log(
  `Wrote ${species.length} species, ${species.filter((page) => page.photo).length} with an open photo, ${species.filter((page) => page.summary).length} with a description, ${species.filter((page) => page.sensitive).length} protected`,
);
