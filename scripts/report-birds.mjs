import fs from 'fs';
import path from 'path';

const root = process.cwd();
const birdsPath = path.join(root, 'birds.json');
const latestPath = path.join(root, 'latest.json');
const levelsPath = path.join(root, 'src', 'game', 'levels.json');
const overridesPath = path.join(root, 'src', 'game', 'birdOverrides.json');

const birdsRaw = JSON.parse(fs.readFileSync(birdsPath, 'utf8'));
const latestRaw = fs.existsSync(latestPath)
  ? JSON.parse(fs.readFileSync(latestPath, 'utf8'))
  : null;
const levelsRaw = JSON.parse(fs.readFileSync(levelsPath, 'utf8'));
const overridesRaw = JSON.parse(fs.readFileSync(overridesPath, 'utf8'));

const l1Min = overridesRaw.thresholds?.l1MinCount ?? 250000;
const l2Min = overridesRaw.thresholds?.l2MinCount ?? 50000;
const manualOverrides = overridesRaw.overrides ?? {};

const l5Statuses = new Set([
  'vulnerable',
  'endangered',
  'critically endangered',
  'extinct in the wild',
  'extinct',
]);

function hashBirdCode(code, salt) {
  const input = `${salt}:${code}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

const powersByTier = { 1: [], 2: [], 3: [], 4: [], 5: [] };
const restrictionsByTier = { 1: [], 2: [], 3: [], 4: [], 5: [] };
for (const p of levelsRaw.powers) powersByTier[p.level]?.push(p);
for (const r of levelsRaw.restrictions) restrictionsByTier[r.level]?.push(r);

const todayCodes = new Set();
for (const reg of Object.values(latestRaw?.regions ?? {})) {
  for (const s of reg?.sightings ?? []) {
    if (s?.code) todayCodes.add(s.code);
  }
}

const rows = [];
for (const b of Object.values(birdsRaw.species ?? {})) {
  if (
    !b?.code ||
    !b?.common ||
    !(b.globalCount > 0) ||
    !b.imageUrl ||
    !b.description?.trim() ||
    !b.wikipediaUrl
  ) {
    continue;
  }
  const status = (b.status ?? '').trim().toLowerCase() || null;
  let level = 3;
  if (status && l5Statuses.has(status)) level = 5;
  else if (status === 'near threatened') level = 4;
  else if (b.globalCount >= l1Min) level = 1;
  else if (b.globalCount >= l2Min) level = 2;

  const pPool = powersByTier[level];
  const rPool = restrictionsByTier[level];
  const pinned = manualOverrides[b.code] ?? {};
  const power =
    pPool.find((p) => p.id === pinned.powerId) ??
    pPool[hashBirdCode(b.code, 'power') % pPool.length];
  const restriction =
    rPool.find((r) => r.id === pinned.restrictionId) ??
    rPool[hashBirdCode(b.code, 'restriction') % rPool.length];

  rows.push({
    code: b.code,
    common: b.common,
    level,
    status: status ?? 'not rated',
    globalCount: b.globalCount,
    inTodaySightings: todayCodes.has(b.code),
    powerId: power.id,
    powerName: power.name,
    restrictionId: restriction.id,
    restrictionName: restriction.name,
  });
}

rows.sort((a, b) => a.level - b.level || a.common.localeCompare(b.common));

const summary = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
const todaySummary = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
for (const r of rows) {
  summary[r.level] += 1;
  if (r.inTodaySightings) todaySummary[r.level] += 1;
}

const outPath = path.join(root, 'src', 'data', 'bird-cards-report.json');
fs.writeFileSync(
  outPath,
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      thresholds: { l1MinCount: l1Min, l2MinCount: l2Min },
      totalEligible: rows.length,
      countsByLevel: summary,
      todayCountsByLevel: todaySummary,
      birds: rows,
    },
    null,
    2
  ) + '\n'
);

console.log(`Wrote ${rows.length} birds to ${path.relative(root, outPath)}`);
console.log('Master counts:', summary);
console.log('Today counts:', todaySummary);
