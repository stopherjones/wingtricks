const WORKER = 'https://ebird-api.chrisjones59.workers.dev';
const OBS_BASE_PATH = '/data/obs';
const TAX_PATH = '/ref/taxonomy/ebird';
const GBIF_DATASET = '4fa7b334-ce0d-4e88-aaae-2e0c138d049e';

const REGIONS = [
  { code: 'CA', name: 'Canada' },
  { code: 'CR', name: 'Costa Rica' },
  { code: 'PE', name: 'Peru' },
  { code: 'IN', name: 'India' },
  { code: 'ES', name: 'Spain' },
  { code: 'GB', name: 'United Kingdom' },
  { code: 'NZ', name: 'New Zealand' },
  { code: 'ZA', name: 'South Africa' }
];

const TARGET_PER_COUNTRY = Number(process.env.TARGET_PER_COUNTRY ?? '30');
const LOOKBACK_DAYS = Number(process.env.LOOKBACK_DAYS ?? '1');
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

async function findRecentSpeciesForRegion(region) {
  console.log(`Fetching recent sightings for ${region.name} (${region.code})...`);
  const params = new URLSearchParams({
    back: String(LOOKBACK_DAYS),
    maxResults: '10000'
  });

  const observations = await getJSON(`${WORKER}${OBS_BASE_PATH}/${region.code}/recent?${params}`);
  if (!Array.isArray(observations)) {
    throw new Error(`Unexpected response from eBird observations endpoint for ${region.code}.`);
  }

  const sorted = [...observations].sort((a, b) => (b.obsDt ?? '').localeCompare(a.obsDt ?? ''));

  const found = new Map();
  for (const obs of sorted) {
    if (!obs.speciesCode || found.has(obs.speciesCode)) continue;
    found.set(obs.speciesCode, {
      code: obs.speciesCode,
      common: obs.comName ?? null,
      scientific: obs.sciName ?? null,
      lastSeenAt: obs.obsDt ?? null,
      lastSeenLocation: obs.locName ?? null,
      regionCode: region.code
    });
    if (found.size >= TARGET_PER_COUNTRY) break;
  }

  console.log(`  -> ${found.size} species selected for ${region.code}`);
  return [...found.values()];
}

async function getTaxonomy(birds) {
  if (!birds.length) return {};
  const taxonomy = {};
  for (let i = 0; i < birds.length; i += 100) {
    const chunk = birds.slice(i, i + 100);
    const params = new URLSearchParams({
      fmt: 'json',
      locale: 'en',
      species: chunk.map(bird => bird.code).join(',')
    });
    const rows = await getJSON(`${WORKER}${TAX_PATH}?${params}`);
    if (!Array.isArray(rows)) throw new Error('Unexpected response from eBird taxonomy endpoint.');
    for (const row of rows) {
      taxonomy[row.speciesCode] = row;
    }
    if (i + 100 < birds.length) await pause(250);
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

// 1. Fetch most recent sightings per country (scoped strictly to today's pull)
const sightingsByRegion = {};
const uniqueRecentByCode = new Map();

for (const region of REGIONS) {
  try {
    const sightings = await findRecentSpeciesForRegion(region);
    sightingsByRegion[region.code] = {
      name: region.name,
      count: sightings.length,
      sightings: sightings.map(s => ({
        code: s.code,
        common: s.common,
        lastSeenAt: s.lastSeenAt,
        lastSeenLocation: s.lastSeenLocation
      }))
    };

    for (const s of sightings) {
      const existing = uniqueRecentByCode.get(s.code);
      if (!existing || (s.lastSeenAt ?? '').localeCompare(existing.lastSeenAt ?? '') > 0) {
        uniqueRecentByCode.set(s.code, s);
      }
    }
  } catch (error) {
    recordFailure(`eBird (${region.code})`, null, error);
    sightingsByRegion[region.code] = { name: region.name, count: 0, sightings: [] };
  }
  await pause(300);
}

const uniqueRecentBirds = [...uniqueRecentByCode.values()];
console.log(`Collected ${uniqueRecentBirds.length} unique species across ${REGIONS.length} countries.`);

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
  updatedAt: master.updatedAt,
  lookbackDays: LOOKBACK_DAYS,
  targetPerCountry: TARGET_PER_COUNTRY,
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
console.log(`Saved daily summary for ${REGIONS.length} countries to ${LATEST_OUTPUT}.`);
console.log(`Recorded ${failures.length} failures this run; ${failureLog.failures.length} unique failure records in ${FAILURES_OUTPUT}.`);
if (reviewQueue.length) {
  console.log(`Species still incomplete after >=${MANUAL_REVIEW_THRESHOLD} attempts (${reviewQueue.length}):`);
  for (const entry of reviewQueue.slice(0, 25)) {
    console.log(`  - ${entry.code} (${entry.common ?? entry.scientific}): missing [${entry.missingFields.join(', ')}]`);
  }
}
