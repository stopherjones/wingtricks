const INAT_BASE = 'https://api.inaturalist.org/v1';
const INAT_AVES_ID = 3;              // iNaturalist taxon id for birds (Aves)
const GBIF_DATASET = '4fa7b334-ce0d-4e88-aaae-2e0c138d049e';

const TARGET_SPECIES = Number(process.env.TARGET_SPECIES ?? '100');
const LOOKBACK_DAYS = Number(process.env.LOOKBACK_DAYS ?? '1');
const CELL_PAUSE_MS = Math.max(1000, Number(process.env.INAT_CELL_PAUSE_MS ?? '1100'));
const CELL_DEG = 30;                 // region grid size: 6 rows x 12 columns
const GRID_ROWS = 180 / CELL_DEG;
const GRID_COLS = 360 / CELL_DEG;
const GLOBAL_YEAR = Number(process.env.GLOBAL_COUNT_YEAR ?? '2025');
const CONCURRENCY = Math.max(1, Number(process.env.ENRICH_CONCURRENCY ?? '1'));
const PAUSE_MS = Math.max(250, Number(process.env.ENRICH_PAUSE_MS ?? '900'));
const MANUAL_REVIEW_THRESHOLD = Math.max(1, Number(process.env.MANUAL_REVIEW_THRESHOLD ?? '3'));

const OUTPUT = 'birds.json';
const LATEST_OUTPUT = 'latest.json';
const FAILURES_OUTPUT = 'failures.json';

const CONTACT_EMAIL = (process.env.CONTACT_EMAIL ?? '').trim();
const USER_AGENT = CONTACT_EMAIL
  ? `GlobalBirdsDailyArchive/1.0 (GitHub Actions; mailto:${CONTACT_EMAIL})`
  : 'GlobalBirdsDailyArchive/1.0 (GitHub Actions)';

const failures = [];

function recordFailure(source, scientific, error, bird = {}) {
  const message = error instanceof Error ? error.message : String(error);
  const failure = {
    recordedAt: new Date().toISOString(),
    source,
    code: bird.code ?? null,
    common: bird.common ?? null,
    scientific: scientific ?? null,
    message
  };
  failures.push(failure);
  console.warn(`${source} lookup unavailable for ${scientific ?? bird.code ?? 'unknown'}: ${message}`);
}

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

function parseRetryAfterMs(headerValue) {
  if (!headerValue) return null;
  const seconds = Number(headerValue);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, 120_000);
  }
  const dateMs = Date.parse(headerValue);
  if (!Number.isNaN(dateMs)) {
    return Math.max(0, Math.min(dateMs - Date.now(), 120_000));
  }
  return null;
}

async function getJSON(url, { retries = 4 } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT, 'Accept': 'application/json' }
      });

      if (response.status === 429 || response.status >= 500) {
        const retryAfterMs = parseRetryAfterMs(response.headers.get('retry-after'));
        const backoffMs = retryAfterMs ?? Math.min(60_000, 2000 * (2 ** attempt)) + Math.floor(Math.random() * 500);
        lastError = new Error(`HTTP ${response.status} for ${url}`);
        if (attempt < retries) {
          console.warn(`Rate-limited/transient error (${response.status}); waiting ${Math.round(backoffMs / 1000)}s before retry ${attempt + 1}/${retries}`);
          await pause(backoffMs);
          continue;
        }
      }

      if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
      return await response.json();
    } catch (error) {
      lastError = error;
      if (attempt < retries) {
        const backoffMs = Math.min(30_000, 1500 * (2 ** attempt)) + Math.floor(Math.random() * 400);
        await pause(backoffMs);
      }
    }
  }
  throw lastError;
}

function getMissingFields(entry) {
  if (!entry) return ['description', 'imageUrl', 'wikipediaUrl', 'wikidataUrl', 'globalCount'];
  const missing = [];
  if (!entry.description) missing.push('description');
  if (!entry.imageUrl) missing.push('imageUrl');
  if (!entry.wikipediaUrl) missing.push('wikipediaUrl');
  if (!entry.wikidataUrl) missing.push('wikidataUrl');
  if (entry.globalCount === null || entry.globalCount === undefined) missing.push('globalCount');
  return missing;
}

function hasCompleteData(entry) {
  return getMissingFields(entry).length === 0;
}

function yesterdayUTC() {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - LOOKBACK_DAYS);
  return d.toISOString().slice(0, 10);
}

// One bounding-box query per grid cell, so every populated region is polled
// directly instead of relying on one global sample.
async function fetchCell(day, row, col) {
  const swlat = row * CELL_DEG - 90;
  const swlng = col * CELL_DEG - 180;
  const params = new URLSearchParams({
    taxon_id: String(INAT_AVES_ID),
    d1: day,
    d2: day,
    swlat: String(swlat),
    swlng: String(swlng),
    nelat: String(swlat + CELL_DEG),
    nelng: String(swlng + CELL_DEG),
    order_by: 'observed_on',
    order: 'desc',
    per_page: '200',
    photos: 'true',
    locale: 'en'
  });
  const data = await getJSON(`${INAT_BASE}/observations?${params}`);
  return (data.results ?? []).map(toSighting);
}

function toSighting(o) {
  const [lng, lat] = o.geojson?.coordinates ?? [];
  const taxon = o.taxon ?? {};
  return {
    code: taxon.id != null ? String(taxon.id) : null,
    rank: taxon.rank ?? null,
    scientific: taxon.name ?? null,
    common: taxon.preferred_common_name ?? taxon.name ?? null,
    lastSeenAt: o.time_observed_at ?? o.observed_on ?? null,
    lastSeenLocation: o.place_guess ?? null,
    lat: typeof lat === 'number' ? lat : null,
    lng: typeof lng === 'number' ? lng : null
  };
}

// Keep the freshest sighting per species, species-rank records only.
function latestPerSpecies(sightings) {
  const map = new Map();
  for (const s of sightings) {
    if (!s.code || s.rank !== 'species') continue;
    const cur = map.get(s.code);
    if (!cur || (s.lastSeenAt ?? '') > (cur.lastSeenAt ?? '')) map.set(s.code, s);
  }
  return [...map.values()].sort((a, b) => (b.lastSeenAt ?? '').localeCompare(a.lastSeenAt ?? ''));
}

// Poll every grid cell, then round-robin across the populated cells, taking the
// freshest species from each in turn until TARGET_SPECIES is reached.
async function collectBalancedPicks(day) {
  const queues = [];
  for (let row = 0; row < GRID_ROWS; row++) {
    for (let col = 0; col < GRID_COLS; col++) {
      const regionCode = `${row},${col}`;
      try {
        const sightings = await fetchCell(day, row, col);
        const unique = latestPerSpecies(sightings).map(s => ({ ...s, regionCode }));
        if (unique.length) queues.push({ key: regionCode, arr: unique, i: 0 });
      } catch (error) {
        recordFailure(`iNaturalist (cell ${regionCode})`, null, error);
      }
      await pause(CELL_PAUSE_MS);
    }
  }
  console.log(`  ${queues.length} of ${GRID_ROWS * GRID_COLS} cells had sightings on ${day}`);

  const picked = [];
  const seen = new Set();
  while (picked.length < TARGET_SPECIES && queues.some(q => q.i < q.arr.length)) {
    for (const q of queues) {
      if (picked.length >= TARGET_SPECIES) break;
      while (q.i < q.arr.length && seen.has(q.arr[q.i].code)) q.i++;
      if (q.i < q.arr.length) {
        const s = q.arr[q.i++];
        seen.add(s.code);
        picked.push(s);
      }
    }
  }
  return picked;
}

function cellName(key) {
  if (key === 'none') return 'Location unknown';
  const [row, col] = key.split(',').map(Number);
  const latMid = row * CELL_DEG - 90 + CELL_DEG / 2;
  const lngMid = col * CELL_DEG - 180 + CELL_DEG / 2;
  return `${Math.abs(latMid)}°${latMid >= 0 ? 'N' : 'S'}, ${Math.abs(lngMid)}°${lngMid >= 0 ? 'E' : 'W'}`;
}

// Family names via iNaturalist taxa, keyed by taxon id (the species code).
async function getTaxonomy(birds) {
  const taxonomy = {};
  const ids = birds.map(b => b.code);
  for (let i = 0; i < ids.length; i += 30) {
    const chunk = ids.slice(i, i + 30);
    const params = new URLSearchParams({ id: chunk.join(','), locale: 'en', per_page: '30' });
    const data = await getJSON(`${INAT_BASE}/taxa?${params}`);
    for (const t of data.results ?? []) {
      const family = [...(t.ancestors ?? []), t].find(x => x.rank === 'family');
      taxonomy[String(t.id)] = {
        familyComName: family?.preferred_common_name ?? null,
        familySciName: family?.name ?? null
      };
    }
    if (i + 30 < ids.length) await pause(1000);
  }
  return taxonomy;
}

async function getGlobalCount(scientific) {
  if (!scientific) return null;
  try {
    const params = new URLSearchParams({
      datasetKey: GBIF_DATASET,
      scientificName: scientific,
      eventDate: `${GLOBAL_YEAR}-01-01,${GLOBAL_YEAR}-12-31`,
      limit: '0'
    });
    const result = await getJSON(`https://api.gbif.org/v1/occurrence/search?${params}`);
    return Number.isFinite(result.count) ? result.count : null;
  } catch (error) {
    recordFailure('GBIF', scientific, error);
    return null;
  }
}

async function findWikidataItem(scientific, bird = {}) {
  if (!scientific) return { item: null, ok: false };
  try {
    const params = new URLSearchParams({
      action: 'wbsearchentities',
      search: scientific,
      language: 'en',
      type: 'item',
      limit: '8',
      format: 'json'
    });
    const search = await getJSON(`https://www.wikidata.org/w/api.php?${params}`);
    for (const candidate of search.search ?? []) {
      const entityData = await getJSON(`https://www.wikidata.org/wiki/Special:EntityData/${candidate.id}.json`);
      const item = entityData.entities?.[candidate.id];
      const scientificNames = item?.claims?.P225 ?? [];
      const exactMatch = scientificNames.some(claim =>
        claim.mainsnak?.datavalue?.value?.toLowerCase() === scientific.toLowerCase()
      );
      if (exactMatch) return { item, ok: true };
      await pause(250);
    }
    return { item: null, ok: true };
  } catch (error) {
    recordFailure('Wikidata', scientific, error, bird);
    return { item: null, ok: false };
  }
}

async function getLabel(entityId, bird = {}) {
  if (!entityId) return null;
  try {
    const params = new URLSearchParams({
      action: 'wbgetentities',
      ids: entityId,
      props: 'labels',
      languages: 'en',
      format: 'json'
    });
    const data = await getJSON(`https://www.wikidata.org/w/api.php?${params}`);
    return data.entities?.[entityId]?.labels?.en?.value ?? null;
  } catch (error) {
    recordFailure('Wikidata label', bird.scientific, error, bird);
    return null;
  }
}

async function enrich(bird, taxonomy, previous = {}) {
  const taxon = taxonomy[bird.code] ?? {};
  const needsWikidata =
    !previous.wikidataUrl ||
    !previous.wikipediaUrl ||
    !previous.description ||
    !previous.imageUrl ||
    !previous.status;

  let description = previous.description ?? '';
  let imageUrl = previous.imageUrl ?? null;
  let status = previous.status ?? null;
  let wikipediaUrl = previous.wikipediaUrl ?? null;
  let wikidataUrl = previous.wikidataUrl ?? null;
  let wikidataOk = previous.wikidataOk ?? false;

  if (needsWikidata) {
    const found = await findWikidataItem(bird.scientific, bird);
    wikidataOk = found.ok;
    const item = found.item;

    if (item) {
      const claims = item.claims ?? {};
      if (!wikidataUrl && item.id) {
        wikidataUrl = `https://www.wikidata.org/wiki/${item.id}`;
      }

      const imageFile = claims.P18?.[0]?.mainsnak?.datavalue?.value;
      if (!imageUrl && imageFile) {
        imageUrl = `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(imageFile)}?width=900`;
      }

      const statusId = claims.P141?.[0]?.mainsnak?.datavalue?.value?.id;
      if (!status && statusId) {
        status = await getLabel(statusId, bird);
      }

      const wikiTitle = item.sitelinks?.enwiki?.title;
      if (wikiTitle) {
        if (!wikipediaUrl) {
          wikipediaUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(wikiTitle.replaceAll(' ', '_'))}`;
        }
        if (!description) {
          try {
            const summary = await getJSON(
              `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(wikiTitle.replaceAll(' ', '_'))}`
            );
            description = summary.extract ?? item.descriptions?.en?.value ?? '';
          } catch (error) {
            recordFailure('Wikipedia summary', bird.scientific, error, bird);
            description = item.descriptions?.en?.value ?? '';
          }
        }
      } else if (!description) {
        description = item.descriptions?.en?.value ?? '';
      }
    }
  } else {
    wikidataOk = true;
  }

  const needsGlobalCount = previous.globalCount === null || previous.globalCount === undefined;
  const globalCount = needsGlobalCount
    ? (await getGlobalCount(bird.scientific)) ?? null
    : previous.globalCount;

  const candidate = {
    description,
    imageUrl,
    wikipediaUrl,
    wikidataUrl,
    globalCount
  };
  const missingFields = getMissingFields(candidate);
  const complete = missingFields.length === 0;
  const attempts = (previous.enrichmentAttempts ?? 0) + 1;

  return {
    code: bird.code,
    common: bird.common ?? previous.common ?? null,
    scientific: bird.scientific ?? previous.scientific ?? null,
    family: taxon.familyComName ?? taxon.familySciName ?? previous.family ?? null,
    description,
    globalCount,
    globalCountYear: previous.globalCountYear ?? GLOBAL_YEAR,
    imageUrl,
    status,
    wikipediaUrl,
    wikidataUrl,
    wikidataOk,
    missingFields,
    enrichmentStatus: complete ? 'complete' : (wikidataOk || globalCount !== null ? 'partial' : 'failed'),
    enrichmentAttempts: attempts,
    lastEnrichmentAttemptAt: new Date().toISOString(),
    enrichedAt: complete || wikidataOk ? new Date().toISOString() : (previous.enrichedAt ?? null),
    skipMissingRetry: previous.skipMissingRetry ?? false
  };
}

async function mapWithLimit(items, limit, mapper) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (true) {
      const index = next++;
      if (index >= items.length) return;
      results[index] = await mapper(items[index]);
      console.log(`Enriched ${index + 1}/${items.length}: ${items[index].common ?? items[index].code}`);
      await pause(PAUSE_MS);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

const { readFile, writeFile } = await import('node:fs/promises');

async function readMaster() {
  try {
    const parsed = JSON.parse(await readFile(OUTPUT, 'utf8'));
    return {
      updatedAt: parsed.updatedAt ?? null,
      regions: parsed.regions ?? REGIONS,
      species: parsed.species && !Array.isArray(parsed.species) ? parsed.species : {}
    };
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return { updatedAt: null, regions: REGIONS, species: {} };
  }
}

// 1. Fetch yesterday's worldwide bird observations and pick a region-balanced set
const day = yesterdayUTC();
console.log(`Polling iNaturalist bird observations for ${day} across ${GRID_ROWS * GRID_COLS} grid cells...`);
const picks = await collectBalancedPicks(day);

const REGIONS = [...new Set(picks.map(p => p.regionCode))]
  .map(code => ({ code, name: cellName(code) }));

const sightingsByRegion = {};
const uniqueRecentByCode = new Map();
for (const region of REGIONS) {
  const inRegion = picks.filter(p => p.regionCode === region.code);
  sightingsByRegion[region.code] = {
    name: region.name,
    count: inRegion.length,
    sightings: inRegion.map(s => ({
      code: s.code,
      common: s.common,
      lastSeenAt: s.lastSeenAt,
      lastSeenLocation: s.lastSeenLocation,
      lastSeenLat: s.lat,
      lastSeenLng: s.lng
    }))
  };
}
for (const p of picks) uniqueRecentByCode.set(p.code, p);

const uniqueRecentBirds = [...uniqueRecentByCode.values()];
console.log(`Selected ${uniqueRecentBirds.length} species across ${REGIONS.length} regions.`);

// 2. Enrich only new birds or incomplete birds present in today's sightings (unless explicitly skipped)
const master = await readMaster();
const now = Date.now();
const refreshAfterMs = 30 * 24 * 60 * 60 * 1000;

const birdsNeedingEnrichment = uniqueRecentBirds.filter(bird => {
  const existing = master.species[bird.code];
  if (!existing) return true;
  if (!existing.skipMissingRetry && !hasCompleteData(existing)) return true;
  if (!existing.enrichedAt) return true;
  return now - Date.parse(existing.enrichedAt) > refreshAfterMs;
});

let enrichedByCode = {};
if (birdsNeedingEnrichment.length) {
  console.log(`Enriching ${birdsNeedingEnrichment.length} new, incomplete, or stale species (concurrency=${CONCURRENCY}).`);
  const taxonomy = await getTaxonomy(birdsNeedingEnrichment);
  const enrichedBirds = await mapWithLimit(
    birdsNeedingEnrichment,
    CONCURRENCY,
    bird => enrich(bird, taxonomy, master.species[bird.code] ?? {})
  );
  enrichedByCode = Object.fromEntries(enrichedBirds.map(bird => [bird.code, bird]));
}

// 3. Merge into master birds.json
for (const region of REGIONS) {
  const regionSightings = sightingsByRegion[region.code]?.sightings ?? [];
  for (const s of regionSightings) {
    const previous = master.species[s.code] ?? {};
    const enrichment = enrichedByCode[s.code] ?? {};
    const countries = { ...(previous.countries ?? {}) };
    countries[region.code] = {
      lastSeenAt: s.lastSeenAt,
      lastSeenLocation: s.lastSeenLocation
    };

    const isNewer = (s.lastSeenAt ?? '').localeCompare(previous.lastSeenAt ?? '') >= 0;
    const merged = {
      ...previous,
      ...enrichment,
      code: s.code,
      common: s.common ?? previous.common ?? null,
      scientific: enrichment.scientific ?? previous.scientific ?? uniqueRecentByCode.get(s.code)?.scientific ?? null,
      lastSeenAt: isNewer ? s.lastSeenAt : previous.lastSeenAt,
      lastSeenLocation: isNewer ? s.lastSeenLocation : previous.lastSeenLocation,
      lastSeenLat: isNewer ? s.lastSeenLat : previous.lastSeenLat,
      lastSeenLng: isNewer ? s.lastSeenLng : previous.lastSeenLng,
      lastSeenRegion: isNewer ? region.code : previous.lastSeenRegion,
      countries
    };

    merged.missingFields = getMissingFields(merged);
    merged.enrichmentStatus = merged.missingFields.length === 0
      ? 'complete'
      : (merged.wikidataOk || merged.globalCount !== null ? 'partial' : 'failed');

    master.species[s.code] = merged;
  }
}

master.updatedAt = new Date().toISOString();
master.regions = REGIONS;
master.species = Object.fromEntries(
  Object.entries(master.species).sort((a, b) =>
    (a[1].common ?? a[0]).localeCompare(b[1].common ?? b[0])
  )
);
await writeFile(OUTPUT, `${JSON.stringify(master, null, 2)}\n`);

// 4. Write lightweight latest.json snapshot for game runtime
const latestSummary = {
  source: 'iNaturalist',
  observationDate: day,
  updatedAt: master.updatedAt,
  lookbackDays: LOOKBACK_DAYS,
  targetSpecies: TARGET_SPECIES,
  regions: sightingsByRegion
};
await writeFile(LATEST_OUTPUT, `${JSON.stringify(latestSummary, null, 2)}\n`);

// 5. Update cumulative failures.json
let failureLog = { updatedAt: null, failures: [] };
try {
  failureLog = JSON.parse(await readFile(FAILURES_OUTPUT, 'utf8'));
  if (!Array.isArray(failureLog.failures)) failureLog.failures = [];
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
for (const failure of failures) {
  const key = [failure.source, failure.code, failure.scientific, failure.message].join('|');
  const existing = failureLog.failures.find(item =>
    [item.source, item.code, item.scientific, item.message].join('|') === key
  );
  if (existing) {
    existing.lastSeenAt = failure.recordedAt;
    existing.occurrences = (existing.occurrences ?? 1) + 1;
  } else {
    failureLog.failures.push({
      ...failure,
      firstSeenAt: failure.recordedAt,
      lastSeenAt: failure.recordedAt,
      occurrences: 1
    });
  }
}
failureLog.updatedAt = new Date().toISOString();
await writeFile(FAILURES_OUTPUT, `${JSON.stringify(failureLog, null, 2)}\n`);

const reviewQueue = Object.values(master.species).filter(
  entry => !entry.skipMissingRetry && (entry.missingFields?.length ?? 0) > 0 && (entry.enrichmentAttempts ?? 0) >= MANUAL_REVIEW_THRESHOLD
);

console.log(`Saved ${Object.keys(master.species).length} species to ${OUTPUT}.`);
console.log(`Saved daily summary for ${REGIONS.length} regions to ${LATEST_OUTPUT}.`);
console.log(`Recorded ${failures.length} failures this run; ${failureLog.failures.length} unique failure records in ${FAILURES_OUTPUT}.`);
if (reviewQueue.length) {
  console.log(`Species still incomplete after >=${MANUAL_REVIEW_THRESHOLD} attempts (${reviewQueue.length}):`);
  for (const entry of reviewQueue.slice(0, 25)) {
    console.log(`  - ${entry.code} (${entry.common ?? entry.scientific}): missing [${entry.missingFields.join(', ')}]`);
  }
}
