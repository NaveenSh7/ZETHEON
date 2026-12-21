/**
 * Builds data/seed/*.json from open sources:
 *   - species, photos and observations: iNaturalist (CC0, CC BY and CC BY-SA only)
 *   - species descriptions: English Wikipedia (CC BY-SA 4.0)
 *
 * The observations are a sample, spread on purpose across states and months, so
 * they must not be used to show how common something is or when it is seen.
 * monthlyRecords holds iNaturalist's full counts for that.
 *
 * The output is checked in, so this only needs running to refresh the data:
 *   npx tsx scripts/fetch-seed-data.ts
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { toApproximateLocation } from "../src/lib/geo";
import { findState } from "../src/server/states";

const USER_AGENT = "zetheon-seed-script/0.1";
const INDIA_PLACE_ID = 6681;
const OPEN_PHOTO_LICENSES = new Set(["cc0", "cc-by", "cc-by-sa"]);
const SIGHTINGS_PER_SPECIES = 13;
const CACHE_DIR = process.env.SEED_CACHE_DIR;

const GROUPS = [
  { group: "birds", taxa: ["Aves"], count: 105 },
  { group: "mammals", taxa: ["Mammalia"], count: 45 },
  { group: "reptiles", taxa: ["Reptilia"], count: 40 },
  { group: "amphibians", taxa: ["Amphibia"], count: 20 },
  { group: "insects", taxa: ["Insecta"], count: 80 },
  { group: "arachnids", taxa: ["Arachnida"], count: 15 },
  { group: "plants", taxa: ["Plantae"], count: 45 },
] as const;

/**
 * Well-known species the ranking misses. It only counts records named at species
 * level, so animals usually recorded by subspecies (elephants, leopards) and
 * rare ones fall outside it.
 */
const ALSO_INCLUDE = [
  "Elephas maximus",
  "Panthera pardus",
  "Panthera leo",
  "Panthera uncia",
  "Melursus ursinus",
  "Canis lupus",
  "Hyaena hyaena",
  "Ailurus fulgens",
  "Manis crassicaudata",
  "Platanista gangetica",
  "Prionailurus bengalensis",
  "Prionailurus viverrinus",
  "Viverricula indica",
  "Buceros bicornis",
  "Antigone antigone",
  "Ardeotis nigriceps",
  "Gyps bengalensis",
  "Gyps indicus",
  "Geochelone elegans",
  "Ophiophagus hannah",
  "Lepidochelys olivacea",
  "Attacus atlas",
  "Nelumbo nucifera",
];

const IUCN_CODES = ["EX", "EW", "CR", "EN", "VU", "NT", "LC", "DD"] as const;
const THREATENED = new Set(["CR", "EN", "VU"]);

/* eslint-disable @typescript-eslint/no-explicit-any -- untyped third-party JSON */

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function getJson(url: string, pauseMs: number): Promise<any> {
  const cacheFile =
    CACHE_DIR && path.join(CACHE_DIR, `${createHash("sha1").update(url).digest("hex")}.json`);
  if (cacheFile && existsSync(cacheFile)) return JSON.parse(readFileSync(cacheFile, "utf8"));

  for (let attempt = 1; ; attempt++) {
    await sleep(pauseMs * attempt ** 2);
    try {
      const response = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
      if (response.status === 429) {
        const wait = Number(response.headers.get("retry-after")) || 15 * attempt;
        console.log(`Rate limited by ${new URL(url).host}, waiting ${wait}s`);
        await sleep(wait * 1000);
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = await response.json();
      if (cacheFile) {
        mkdirSync(CACHE_DIR!, { recursive: true });
        writeFileSync(cacheFile, JSON.stringify(body));
      }
      return body;
    } catch (error) {
      if (attempt === 6) throw new Error(`${url}: ${String(error)}`);
    }
  }
}

const inat = (url: string) => getJson(`https://api.inaturalist.org${url}`, 1050);

function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

const LOWERCASE_WORDS = new Set(["and", "of", "the"]);

/** iNaturalist's names mix "Asian Koel" with "Banded kukri snake". */
function titleCase(value: string) {
  return value
    .split(" ")
    .map((word, index) =>
      index > 0 && LOWERCASE_WORDS.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1),
    )
    .join(" ");
}

function photoSize(url: string, size: "medium" | "large") {
  return url.replace(/\/(square|small|medium|large|original)\./, `/${size}.`);
}

/** "(c) Jane Doe, some rights reserved (CC BY), uploaded by jdoe" -> "Jane Doe" */
function creditName(attribution: string, fallback: string) {
  const match = attribution.match(/^\(c\) (.+?), (?:some|no|all) rights reserved/i);
  return match ? match[1] : fallback;
}

const SECTION_PATTERNS = {
  appearance:
    /^(description|anatomy|appearance|characteristics|morphology|identification|taxonomy and description)/i,
  habitat: /^(distribution|habitat|range|ecology and habitat|geographic)/i,
  behaviour: /^(behaviou?r|ecology|biology|feeding|diet|life cycle|breeding|reproduction)/i,
};

function tidy(text: string, limit: number) {
  const clean = text
    .replace(/\[\d+\]/g, "")
    // Pronunciations are stripped from extracts, leaving "()" or "(, meaning".
    .replace(/\(\s*[;,]?\s*\)/g, "")
    .replace(/\(\s*[;,]\s*/g, "(")
    .replace(/\s+/g, " ")
    .replace(/\s+([.,;])/g, "$1")
    .trim();
  // A paragraph that introduces a list is left hanging without it.
  if (/[:;,]$/.test(clean)) return clean.slice(0, clean.lastIndexOf(". ") + 1);
  if (clean.length <= limit) return clean;
  const cut = clean.slice(0, limit);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf(".) "));
  return end > limit * 0.35 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

function parseArticle(extract: string) {
  const parts = extract.split(/^(==+) (.+?) \1$/m);
  const sections: { heading: string; text: string }[] = [];
  for (let i = 1; i < parts.length; i += 3) {
    sections.push({ heading: parts[i + 1].trim(), text: parts[i + 2].trim() });
  }
  const find = (pattern: RegExp) => {
    const section = sections.find((s) => pattern.test(s.heading) && s.text.length > 80);
    if (!section) return null;
    const paragraph = section.text.split(/\n+/).find((p) => p.length > 80);
    return paragraph ? tidy(paragraph, 620) || null : null;
  };
  return {
    summary: tidy(parts[0].split(/\n+/)[0] ?? "", 640) || null,
    appearance: find(SECTION_PATTERNS.appearance),
    habitat: find(SECTION_PATTERNS.habitat),
    behaviour: find(SECTION_PATTERNS.behaviour),
  };
}

async function getArticle(title: string): Promise<{ title: string; extract: string } | null> {
  const data = await getJson(
    "https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&prop=extracts&explaintext=1&redirects=1" +
      `&titles=${encodeURIComponent(title)}`,
    1100,
  );
  const page = data.query?.pages?.[0];
  return page?.extract ? page : null;
}

/** Picks records that spread across states and months, preferring liked photos. */
function spread<T extends { state: string; month: number; faves: number }>(rows: T[], n: number) {
  const pool = [...rows].sort((a, b) => b.faves - a.faves);
  const states = new Map<string, number>();
  const months = new Map<number, number>();
  const picked: T[] = [];
  while (picked.length < n && pool.length > 0) {
    let best = 0;
    let bestCost = Infinity;
    pool.forEach((row, index) => {
      const cost = (states.get(row.state) ?? 0) * 2 + (months.get(row.month) ?? 0) * 1.5;
      if (cost < bestCost) {
        best = index;
        bestCost = cost;
      }
    });
    const [row] = pool.splice(best, 1);
    states.set(row.state, (states.get(row.state) ?? 0) + 1);
    months.set(row.month, (months.get(row.month) ?? 0) + 1);
    picked.push(row);
  }
  return picked;
}

async function main() {
  const openFilter = `place_id=${INDIA_PLACE_ID}&quality_grade=research&license=cc0,cc-by&photo_license=cc0,cc-by`;

  const ids: { id: number; group: string }[] = [];
  for (const { group, taxa, count } of GROUPS) {
    const data = await inat(
      `/v2/observations/species_counts?${openFilter}&hrank=species&lrank=species&iconic_taxa=${taxa.join(",")}&per_page=${count}` +
        `&fields=(count:!t,taxon:(id:!t,name:!t,rank:!t))`,
    );
    for (const row of data.results) ids.push({ id: row.taxon.id, group });
    console.log(`${group}: ${data.results.length} of ${data.total_results} species`);
  }

  for (const name of ALSO_INCLUDE) {
    const data = await inat(
      `/v2/taxa?q=${encodeURIComponent(name)}&rank=species&per_page=5&fields=(id:!t,name:!t,iconic_taxon_name:!t)`,
    );
    const taxon = data.results.find((row: any) => row.name === name);
    const group = GROUPS.find(({ taxa }) =>
      (taxa as readonly string[]).includes(taxon?.iconic_taxon_name),
    );
    if (!taxon || !group) throw new Error(`${name} wasn't found on iNaturalist`);
    if (!ids.some((row) => row.id === taxon.id)) ids.push({ id: taxon.id, group: group.group });
  }

  const details = new Map<number, any>();
  for (let i = 0; i < ids.length; i += 30) {
    const batch = ids.slice(i, i + 30).map((row) => row.id);
    const data = await inat(
      `/v1/taxa/${batch.join(",")}?locale=en&preferred_place_id=${INDIA_PLACE_ID}&per_page=30`,
    );
    for (const taxon of data.results) details.set(taxon.id, taxon);
  }

  const species: any[] = [];
  const sightings: any[] = [];
  const usedSlugs = new Set<string>();

  for (const [index, { id, group }] of ids.entries()) {
    const taxon = details.get(id);
    if (!taxon) continue;

    const statuses = (taxon.conservation_statuses ?? []).filter(
      (status: any) => !status.place || status.place.id === INDIA_PLACE_ID,
    );
    const iucnStatus = statuses.find(
      (status: any) => !status.place && /IUCN/i.test(status.authority ?? ""),
    );
    const iucnCode = String(iucnStatus?.status ?? "").toUpperCase();
    const iucn = (IUCN_CODES as readonly string[]).includes(iucnCode) ? iucnCode : null;
    const sensitive =
      THREATENED.has(iucn ?? "") ||
      statuses.some((status: any) => ["obscured", "private"].includes(status.geoprivacy));

    const data = await inat(
      `/v2/observations?${openFilter}&taxon_id=${id}&per_page=80&order_by=random&acc_below=${sensitive ? 60000 : 5000}` +
        `&fields=(id:!t,uri:!t,observed_on:!t,location:!t,obscured:!t,license_code:!t,faves_count:!t,` +
        `user:(login:!t,name:!t),photos:(url:!t,license_code:!t,attribution:!t,original_dimensions:(width:!t,height:!t)))`,
    );

    const candidates = data.results.flatMap((row: any) => {
      const photo = row.photos?.find(
        (p: any) => OPEN_PHOTO_LICENSES.has(p.license_code) && p.original_dimensions?.width,
      );
      if (!photo || !row.location || !row.observed_on) return [];
      const [lat, lng] = row.location.split(",").map(Number);
      const state = findState(lat, lng);
      if (!state) return [];
      const point =
        sensitive && !row.obscured
          ? toApproximateLocation(lat, lng)
          : { lat: Number(lat.toFixed(4)), lng: Number(lng.toFixed(4)) };
      const observer = row.user?.name?.trim() || row.user?.login || "iNaturalist user";
      return [
        {
          id: `inat-${row.id}`,
          speciesSlug: "",
          observedOn: row.observed_on,
          ...point,
          approximate: Boolean(row.obscured || sensitive),
          state,
          month: Number(row.observed_on.slice(5, 7)),
          faves: row.faves_count ?? 0,
          photoUrl: photoSize(photo.url, "large"),
          photoWidth: photo.original_dimensions.width,
          photoHeight: photo.original_dimensions.height,
          photoCredit: creditName(photo.attribution ?? "", observer),
          photoLicense: photo.license_code,
          observer,
          sourceUrl: row.uri,
        },
      ];
    });
    const picked = spread<any>(candidates, SIGHTINGS_PER_SPECIES);

    const histogram = await inat(
      `/v1/observations/histogram?place_id=${INDIA_PLACE_ID}&quality_grade=research&taxon_id=${id}&date_field=observed&interval=month_of_year`,
    );
    const monthlyRecords = Array.from(
      { length: 12 },
      (_, month) => histogram.results.month_of_year[month + 1] ?? 0,
    );

    const commonName = taxon.preferred_common_name
      ? titleCase(taxon.preferred_common_name)
      : taxon.name;
    let slug = slugify(commonName);
    if (usedSlugs.has(slug)) slug = slugify(`${commonName} ${taxon.name}`);
    usedSlugs.add(slug);

    let openPhoto = [
      taxon.default_photo,
      ...(taxon.taxon_photos ?? []).map((p: any) => p.photo),
    ].find(
      (p: any) => p && OPEN_PHOTO_LICENSES.has(p.license_code) && p.original_dimensions?.width,
    );
    if (!openPhoto) {
      // No openly licensed photo was picked for this species, so take its most liked one.
      const liked = await inat(
        `/v2/observations?taxon_id=${id}&quality_grade=research&photo_license=cc0,cc-by,cc-by-sa&order_by=votes&per_page=5` +
          `&fields=(photos:(id:!t,url:!t,license_code:!t,attribution:!t,original_dimensions:(width:!t,height:!t)))`,
      );
      openPhoto = liked.results
        .flatMap((row: any) => row.photos?.slice(0, 1) ?? [])
        .find((p: any) => OPEN_PHOTO_LICENSES.has(p.license_code) && p.original_dimensions?.width);
    }
    const photo = openPhoto
      ? {
          url: photoSize(openPhoto.url ?? openPhoto.square_url ?? openPhoto.medium_url, "large"),
          width: openPhoto.original_dimensions.width,
          height: openPhoto.original_dimensions.height,
          credit: creditName(
            openPhoto.attribution ?? "",
            openPhoto.attribution_name ?? "iNaturalist user",
          ),
          license: openPhoto.license_code,
          sourceUrl: `https://www.inaturalist.org/photos/${openPhoto.id}`,
        }
      : picked[0]
        ? {
            url: picked[0].photoUrl,
            width: picked[0].photoWidth,
            height: picked[0].photoHeight,
            credit: picked[0].photoCredit,
            license: picked[0].photoLicense,
            sourceUrl: picked[0].sourceUrl,
          }
        : null;
    if (!photo) continue;

    const linkedTitle = taxon.wikipedia_url
      ? decodeURIComponent(taxon.wikipedia_url.split("/wiki/")[1] ?? "").replace(/_/g, " ")
      : taxon.name;
    // A shared common name leads to a list of species instead of an article.
    const isList = (text: string) => /(?:refer to|:)$/.test(text.split("\n")[0].trim());
    let page = await getArticle(linkedTitle);
    if (page && isList(page.extract)) page = await getArticle(taxon.name);
    if (page && isList(page.extract)) page = null;
    const article = page && parseArticle(page.extract);

    const rank = (name: string) =>
      taxon.ancestors?.find((ancestor: any) => ancestor.rank === name)?.name ?? null;

    species.push({
      slug,
      inatTaxonId: taxon.id,
      commonName,
      scientificName: taxon.name,
      group,
      orderName: rank("order"),
      familyName: rank("family"),
      iucn,
      sensitive,
      summary: article?.summary ?? null,
      appearance: article?.appearance ?? null,
      habitat: article?.habitat ?? null,
      behaviour: article?.behaviour ?? null,
      wikipediaUrl: page
        ? `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, "_"))}`
        : null,
      monthlyRecords,
      photo,
    });
    for (const { month: _month, faves: _faves, ...row } of picked) {
      void _month;
      void _faves;
      sightings.push({ ...row, speciesSlug: slug });
    }
    if (index % 25 === 0)
      console.log(`${index + 1}/${ids.length} ${commonName}: ${picked.length} sightings`);
  }

  species.sort((a, b) => a.commonName.localeCompare(b.commonName));
  const lines = (rows: any[]) => `[\n${rows.map((row) => JSON.stringify(row)).join(",\n")}\n]\n`;
  writeFileSync("data/seed/species.json", lines(species));
  writeFileSync("data/seed/sightings.json", lines(sightings));
  console.log(`Wrote ${species.length} species and ${sightings.length} sightings`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
