import rawBirdsBundle from '../data/birds.json';
import rawLatestBundle from '../data/latest.json';
import birdOverridesData from './birdOverrides.json';
import { POWER_CATALOG, RESTRICTION_CATALOG } from './catalog';
import type { PowerDef, RestrictionDef, Tier } from './types';

export interface RawBirdCountryEntry {
  readonly lastSeenAt?: string;
  readonly lastSeenLocation?: string;
}

export interface RawBirdRecord {
  readonly code: string;
  readonly common: string;
  readonly scientific?: string;
  readonly family?: string;
  readonly description?: string | null;
  readonly globalCount?: number | null;
  readonly globalCountYear?: number | null;
  readonly imageUrl?: string | null;
  readonly status?: string | null;
  readonly wikipediaUrl?: string | null;
  readonly wikidataUrl?: string | null;
  readonly enrichedAt?: string | null;
  readonly lastSeenAt?: string | null;
  readonly lastSeenLocation?: string | null;
  readonly lastSeenRegion?: string | null;
  readonly lastSeenLat?: number | null;
  readonly lastSeenLng?: number | null;
  readonly countries?: Record<string, RawBirdCountryEntry>;
}

export interface RawBirdsFile {
  readonly updatedAt?: string;
  readonly regions?: Record<string, string>;
  readonly species: Record<string, RawBirdRecord>;
}

export interface RawLatestSighting {
  readonly code: string;
  readonly common?: string;
  readonly lastSeenAt?: string;
  readonly lastSeenLocation?: string;
}

export interface RawLatestRegion {
  readonly name?: string;
  readonly count?: number;
  readonly sightings?: readonly RawLatestSighting[];
}

export interface RawLatestFile {
  readonly updatedAt?: string;
  readonly lookbackDays?: number;
  readonly targetPerCountry?: number;
  readonly regions?: Record<string, RawLatestRegion>;
}

export interface BirdCard {
  readonly code: string;
  readonly common: string;
  readonly scientific: string;
  readonly family: string;
  readonly description: string;
  readonly globalCount: number;
  readonly globalCountYear: number | null;
  readonly imageUrl: string;
  readonly status: string | null;
  readonly wikipediaUrl: string;
  readonly wikidataUrl: string | null;
  readonly lastSeenAt: string | null;
  readonly lastSeenLocation: string | null;
  readonly lastSeenRegion: string | null;
  readonly lastSeenLat: number | null;
  readonly lastSeenLng: number | null;
  readonly level: Tier;
  readonly inTodaySightings: boolean;
  readonly power: PowerDef;
  readonly restriction: RestrictionDef;
}

export interface BirdLevelCounts {
  readonly master: number;
  readonly today: number;
}

export interface BirdDataset {
  readonly all: readonly BirdCard[];
  readonly byCode: ReadonlyMap<string, BirdCard>;
  readonly byLevelMaster: Readonly<Record<Tier, readonly BirdCard[]>>;
  readonly byLevelToday: Readonly<Record<Tier, readonly BirdCard[]>>;
  readonly countsByLevel: Readonly<Record<Tier, BirdLevelCounts>>;
  readonly todayCodes: ReadonlySet<string>;
  readonly updatedAt: string | null;
  readonly latestUpdatedAt: string | null;
  readonly regionNames: Readonly<Record<string, string>>;
}

export interface BirdStatusMeta {
  readonly shortCode: string;
  readonly label: string;
  readonly badgeClass: string;
  readonly dotClass: string;
}

interface BirdOverrideEntry {
  readonly powerId?: string;
  readonly restrictionId?: string;
}

interface BirdOverridesConfig {
  readonly thresholds?: {
    readonly l1MinCount?: number;
    readonly l2MinCount?: number;
  };
  readonly overrides?: Record<string, BirdOverrideEntry>;
}

const OVERRIDES_CONFIG = birdOverridesData as BirdOverridesConfig;

export const BIRD_VOLUME_THRESHOLDS = {
  l1MinCount: OVERRIDES_CONFIG.thresholds?.l1MinCount ?? 250_000,
  l2MinCount: OVERRIDES_CONFIG.thresholds?.l2MinCount ?? 50_000,
} as const;

const MANUAL_OVERRIDES: Record<string, BirdOverrideEntry> =
  OVERRIDES_CONFIG.overrides ?? {};

const TIERS: readonly Tier[] = [1, 2, 3, 4, 5];

const L5_STATUSES = new Set([
  'vulnerable',
  'endangered',
  'critically endangered',
  'extinct in the wild',
  'extinct',
]);

export function normalizeBirdStatus(status?: string | null): string | null {
  if (!status) return null;
  const cleaned = status.trim().toLowerCase();
  return cleaned.length > 0 ? cleaned : null;
}

export function getBirdStatusMeta(status?: string | null): BirdStatusMeta {
  const norm = normalizeBirdStatus(status);
  switch (norm) {
    case 'least concern':
      return {
        shortCode: 'LC',
        label: 'Least Concern',
        badgeClass: 'bg-[#5E7347]/15 text-[#41532E] border-[#5E7347]/35',
        dotClass: 'bg-[#5E7347]',
      };
    case 'near threatened':
      return {
        shortCode: 'NT',
        label: 'Near Threatened',
        badgeClass: 'bg-[#B97B1C]/16 text-[#7D4F09] border-[#B97B1C]/40',
        dotClass: 'bg-[#B97B1C]',
      };
    case 'vulnerable':
      return {
        shortCode: 'VU',
        label: 'Vulnerable',
        badgeClass: 'bg-[#B85021]/15 text-[#8A3410] border-[#B85021]/40',
        dotClass: 'bg-[#B85021]',
      };
    case 'endangered':
      return {
        shortCode: 'EN',
        label: 'Endangered',
        badgeClass: 'bg-[#A13322]/15 text-[#7A2013] border-[#A13322]/40',
        dotClass: 'bg-[#A13322]',
      };
    case 'critically endangered':
      return {
        shortCode: 'CR',
        label: 'Critically Endangered',
        badgeClass: 'bg-[#8D1E16]/16 text-[#69130D] border-[#8D1E16]/45',
        dotClass: 'bg-[#8D1E16]',
      };
    case 'extinct in the wild':
      return {
        shortCode: 'EW',
        label: 'Extinct in the Wild',
        badgeClass: 'bg-[#5A4638]/18 text-[#3E2F24] border-[#5A4638]/40',
        dotClass: 'bg-[#5A4638]',
      };
    case 'extinct':
      return {
        shortCode: 'EX',
        label: 'Extinct',
        badgeClass: 'bg-[#3A291E]/18 text-[#2A1D15] border-[#3A291E]/40',
        dotClass: 'bg-[#3A291E]',
      };
    default:
      return {
        shortCode: 'NR',
        label: 'Not Rated',
        badgeClass: 'bg-[#8E765B]/14 text-[#5D4B3B] border-[#8E765B]/30',
        dotClass: 'bg-[#8E765B]',
      };
  }
}

export function isEligibleBirdRecord(raw: RawBirdRecord): boolean {
  if (!raw || typeof raw.code !== 'string' || !raw.code.trim()) return false;
  if (typeof raw.common !== 'string' || !raw.common.trim()) return false;
  if (typeof raw.globalCount !== 'number' || raw.globalCount <= 0) return false;
  if (typeof raw.imageUrl !== 'string' || !raw.imageUrl.trim()) return false;
  if (typeof raw.description !== 'string' || !raw.description.trim()) {
    return false;
  }
  if (typeof raw.wikipediaUrl !== 'string' || !raw.wikipediaUrl.trim()) {
    return false;
  }
  return true;
}

export function classifyBirdLevel(
  raw: Pick<RawBirdRecord, 'status' | 'globalCount'>,
  thresholds = BIRD_VOLUME_THRESHOLDS
): Tier {
  const status = normalizeBirdStatus(raw.status);
  if (status && L5_STATUSES.has(status)) return 5;
  if (status === 'near threatened') return 4;

  const count = raw.globalCount ?? 0;
  if (count >= thresholds.l1MinCount) return 1;
  if (count >= thresholds.l2MinCount) return 2;
  return 3;
}

/**
 * Stable FNV-1a 32-bit hash so every species code maps deterministically to a
 * fixed power and restriction across runs, sessions, and daily refreshes.
 */
export function hashBirdCode(code: string, salt: string): number {
  const input = `${salt}:${code}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

const POWERS_BY_TIER: Readonly<Record<Tier, readonly PowerDef[]>> = {
  1: POWER_CATALOG.filter((p) => p.tier === 1),
  2: POWER_CATALOG.filter((p) => p.tier === 2),
  3: POWER_CATALOG.filter((p) => p.tier === 3),
  4: POWER_CATALOG.filter((p) => p.tier === 4),
  5: POWER_CATALOG.filter((p) => p.tier === 5),
};

const RESTRICTIONS_BY_TIER: Readonly<Record<Tier, readonly RestrictionDef[]>> = {
  1: RESTRICTION_CATALOG.filter((r) => r.tier === 1),
  2: RESTRICTION_CATALOG.filter((r) => r.tier === 2),
  3: RESTRICTION_CATALOG.filter((r) => r.tier === 3),
  4: RESTRICTION_CATALOG.filter((r) => r.tier === 4),
  5: RESTRICTION_CATALOG.filter((r) => r.tier === 5),
};

const POWER_BY_ID = new Map(POWER_CATALOG.map((p) => [p.id, p]));
const RESTRICTION_BY_ID = new Map(RESTRICTION_CATALOG.map((r) => [r.id, r]));

function bindPowerForBird(code: string, level: Tier): PowerDef {
  const pinnedId = MANUAL_OVERRIDES[code]?.powerId;
  if (pinnedId) {
    const pinned = POWER_BY_ID.get(pinnedId);
    if (pinned && pinned.tier === level) return pinned;
    if (typeof console !== 'undefined') {
      console.warn(
        `[birds] Power override "${pinnedId}" for "${code}" does not match level L${level}; using deterministic pick.`
      );
    }
  }
  const pool = POWERS_BY_TIER[level].length > 0 ? POWERS_BY_TIER[level] : POWER_CATALOG;
  return pool[hashBirdCode(code, 'power') % pool.length];
}

function bindRestrictionForBird(code: string, level: Tier): RestrictionDef {
  const pinnedId = MANUAL_OVERRIDES[code]?.restrictionId;
  if (pinnedId) {
    const pinned = RESTRICTION_BY_ID.get(pinnedId);
    if (pinned && pinned.tier === level) return pinned;
    if (typeof console !== 'undefined') {
      console.warn(
        `[birds] Restriction override "${pinnedId}" for "${code}" does not match level L${level}; using deterministic pick.`
      );
    }
  }
  const pool =
    RESTRICTIONS_BY_TIER[level].length > 0
      ? RESTRICTIONS_BY_TIER[level]
      : RESTRICTION_CATALOG;
  return pool[hashBirdCode(code, 'restriction') % pool.length];
}

function extractTodayCodes(latest?: RawLatestFile | null): Set<string> {
  const codes = new Set<string>();
  if (!latest?.regions) return codes;
  for (const region of Object.values(latest.regions)) {
    const sightings = region?.sightings;
    if (!Array.isArray(sightings)) continue;
    for (const entry of sightings) {
      if (entry && typeof entry.code === 'string' && entry.code.trim()) {
        codes.add(entry.code);
      }
    }
  }
  return codes;
}

export function buildBirdDataset(
  rawBirds: RawBirdsFile,
  rawLatest?: RawLatestFile | null
): BirdDataset {
  const todayCodes = extractTodayCodes(rawLatest);
  const all: BirdCard[] = [];
  const byCode = new Map<string, BirdCard>();
  const byLevelMaster: Record<Tier, BirdCard[]> = { 1: [], 2: [], 3: [], 4: [], 5: [] };
  const byLevelToday: Record<Tier, BirdCard[]> = { 1: [], 2: [], 3: [], 4: [], 5: [] };

  const regionNames: Record<string, string> = {};
  if (rawBirds.regions) {
    for (const [code, name] of Object.entries(rawBirds.regions)) {
      if (typeof name === 'string') regionNames[code] = name;
    }
  }
  if (rawLatest?.regions) {
    for (const [code, reg] of Object.entries(rawLatest.regions)) {
      if (reg?.name && !regionNames[code]) regionNames[code] = reg.name;
    }
  }

  for (const record of Object.values(rawBirds.species ?? {})) {
    if (!isEligibleBirdRecord(record)) continue;
    const level = classifyBirdLevel(record);
    const inTodaySightings = todayCodes.has(record.code);
    const card: BirdCard = {
      code: record.code,
      common: record.common.trim(),
      scientific: (record.scientific ?? '').trim(),
      family: (record.family ?? '').trim(),
      description: (record.description ?? '').trim(),
      globalCount: record.globalCount!,
      globalCountYear:
        typeof record.globalCountYear === 'number'
          ? record.globalCountYear
          : null,
      imageUrl: record.imageUrl!.trim(),
      status: normalizeBirdStatus(record.status),
      wikipediaUrl: record.wikipediaUrl!.trim(),
      wikidataUrl: record.wikidataUrl?.trim() || null,
      lastSeenAt: record.lastSeenAt?.trim() || null,
      lastSeenLocation: record.lastSeenLocation?.trim() || null,
      lastSeenRegion: record.lastSeenRegion?.trim() || null,
      lastSeenLat: typeof record.lastSeenLat === 'number' ? record.lastSeenLat : null,
      lastSeenLng: typeof record.lastSeenLng === 'number' ? record.lastSeenLng : null,
      level,
      inTodaySightings,
      power: bindPowerForBird(record.code, level),
      restriction: bindRestrictionForBird(record.code, level),
    };
    all.push(card);
    byCode.set(card.code, card);
    byLevelMaster[level].push(card);
    if (inTodaySightings) {
      byLevelToday[level].push(card);
    }
  }

  all.sort((a, b) => a.level - b.level || a.common.localeCompare(b.common));
  for (const tier of TIERS) {
    byLevelMaster[tier].sort((a, b) => a.common.localeCompare(b.common));
    byLevelToday[tier].sort((a, b) => a.common.localeCompare(b.common));
  }

  const countsByLevel: Record<Tier, BirdLevelCounts> = {
    1: { master: byLevelMaster[1].length, today: byLevelToday[1].length },
    2: { master: byLevelMaster[2].length, today: byLevelToday[2].length },
    3: { master: byLevelMaster[3].length, today: byLevelToday[3].length },
    4: { master: byLevelMaster[4].length, today: byLevelToday[4].length },
    5: { master: byLevelMaster[5].length, today: byLevelToday[5].length },
  };

  return {
    all,
    byCode,
    byLevelMaster,
    byLevelToday,
    countsByLevel,
    todayCodes,
    updatedAt: rawBirds.updatedAt ?? null,
    latestUpdatedAt: rawLatest?.updatedAt ?? null,
    regionNames,
  };
}

export const BUNDLED_BIRD_DATASET: BirdDataset = buildBirdDataset(
  rawBirdsBundle as unknown as RawBirdsFile,
  rawLatestBundle as unknown as RawLatestFile
);

/**
 * Attempts to fetch fresh daily bird data from the published site root.
 * Falls back silently to null so the bundled snapshot stays active offline
 * or in local previews without interrupting play.
 */
export async function loadLiveBirdDataset(): Promise<BirdDataset | null> {
  try {
    const [birdsRes, latestRes] = await Promise.all([
      fetch('./birds.json', { cache: 'no-cache' }),
      fetch('./latest.json', { cache: 'no-cache' }).catch(() => null),
    ]);
    if (!birdsRes.ok) return null;
    const rawBirds = (await birdsRes.json()) as RawBirdsFile;
    if (!rawBirds || typeof rawBirds.species !== 'object') return null;

    let rawLatest: RawLatestFile | null = null;
    if (latestRes && latestRes.ok) {
      rawLatest = (await latestRes.json()) as RawLatestFile;
    }

    const built = buildBirdDataset(rawBirds, rawLatest);
    return built.all.length > 0 ? built : null;
  } catch {
    return null;
  }
}

function pickFromPool(
  pool: readonly BirdCard[],
  rng: () => number
): BirdCard | null {
  if (pool.length === 0) return null;
  return pool[Math.floor(rng() * pool.length)];
}

/**
 * Draws a bird card for a requested level, preferring today's unseen sightings,
 * then master unseen birds, then relaxing the "seen this run" constraint while
 * still honoring excludeCodes when possible.
 */
export function drawBirdForLevel(
  dataset: BirdDataset,
  tier: Tier,
  usedCodes: ReadonlySet<string>,
  excludeCodes: ReadonlySet<string> = new Set(),
  rng: () => number = Math.random
): BirdCard {
  const todayPool = dataset.byLevelToday[tier];
  const masterPool = dataset.byLevelMaster[tier];

  const todayUnseen = todayPool.filter(
    (b) => !usedCodes.has(b.code) && !excludeCodes.has(b.code)
  );
  const pickedTodayUnseen = pickFromPool(todayUnseen, rng);
  if (pickedTodayUnseen) return pickedTodayUnseen;

  const masterUnseen = masterPool.filter(
    (b) => !usedCodes.has(b.code) && !excludeCodes.has(b.code)
  );
  const pickedMasterUnseen = pickFromPool(masterUnseen, rng);
  if (pickedMasterUnseen) return pickedMasterUnseen;

  const todayNotExcluded = todayPool.filter((b) => !excludeCodes.has(b.code));
  const pickedTodayRetry = pickFromPool(todayNotExcluded, rng);
  if (pickedTodayRetry) return pickedTodayRetry;

  const masterNotExcluded = masterPool.filter((b) => !excludeCodes.has(b.code));
  const pickedMasterRetry = pickFromPool(masterNotExcluded, rng);
  if (pickedMasterRetry) return pickedMasterRetry;

  // Fallback to any bird at all only if this tier is completely empty.
  const anyUnseen = dataset.all.filter(
    (b) => !usedCodes.has(b.code) && !excludeCodes.has(b.code)
  );
  return (
    pickFromPool(anyUnseen, rng) ??
    pickFromPool(dataset.all.filter((b) => !excludeCodes.has(b.code)), rng) ??
    dataset.all[Math.floor(rng() * dataset.all.length)]
  );
}

/**
 * Computes weighted fuzzy level odds for Hand 2+ so difficulty weaves upward
 * organically (e.g. L1 -> L2 -> L1 -> L2 -> L3 -> L2 -> L4 -> L3 -> L5) while
 * factoring in the actual available sightings pool per level.
 */
export function chooseFuzzyEncounterLevel(
  dataset: BirdDataset,
  handNumber: number,
  lastLevel: Tier | null,
  usedCodes: ReadonlySet<string>,
  rng: () => number = Math.random
): Tier {
  const step = Math.max(0, handNumber - 2);
  // Gentle upward drift that never forces a strict staircase.
  const targetCenter = Math.min(4.2, 1.3 + step * 0.44);
  const spread = 1.25;
  // Soft cap keeps early hands welcoming while unlocking rare tiers quickly.
  const maxUnlockedTier: Tier =
    handNumber <= 2 ? 2 : handNumber === 3 ? 3 : handNumber === 4 ? 4 : 5;

  const candidates: Array<{ tier: Tier; weight: number }> = [];

  for (const tier of TIERS) {
    if (tier > maxUnlockedTier) continue;
    const todayUnseenCount = dataset.byLevelToday[tier].filter(
      (b) => !usedCodes.has(b.code)
    ).length;
    const masterUnseenCount = dataset.byLevelMaster[tier].filter(
      (b) => !usedCodes.has(b.code)
    ).length;
    const masterCount = dataset.byLevelMaster[tier].length;
    const poolCount =
      todayUnseenCount > 0
        ? todayUnseenCount
        : masterUnseenCount > 0
          ? masterUnseenCount * 0.65
          : masterCount * 0.25;

    if (poolCount <= 0) continue;

    // Square-root dampens the huge L3 count so rare L4/L5 sightings still surface.
    const poolWeight = Math.sqrt(poolCount);
    const dist = tier - targetCenter;
    const curveWeight = Math.exp(-(dist * dist) / (2 * spread * spread));
    // Slight nudge against repeating the exact same level back-to-back too often.
    const repeatFactor = lastLevel === tier ? 0.68 : 1;

    candidates.push({
      tier,
      weight: poolWeight * curveWeight * repeatFactor,
    });
  }

  if (candidates.length === 0) return 1;
  const total = candidates.reduce((sum, c) => sum + c.weight, 0);
  let roll = rng() * total;
  for (const c of candidates) {
    roll -= c.weight;
    if (roll <= 0) return c.tier;
  }
  return candidates[candidates.length - 1].tier;
}

export function drawFuzzyEncounterBird(
  dataset: BirdDataset,
  handNumber: number,
  lastLevel: Tier | null,
  usedCodes: ReadonlySet<string>,
  excludeCodes: ReadonlySet<string> = new Set(),
  rng: () => number = Math.random
): BirdCard {
  const tier = chooseFuzzyEncounterLevel(
    dataset,
    handNumber,
    lastLevel,
    usedCodes,
    rng
  );
  return drawBirdForLevel(dataset, tier, usedCodes, excludeCodes, rng);
}

export function formatGlobalCount(count: number): string {
  return count.toLocaleString('en-US');
}

export function formatSightingRegion(
  bird: BirdCard,
  regionNames: Readonly<Record<string, string>>
): string {
  if (!bird.lastSeenRegion) return bird.lastSeenLocation ?? '';
  const name = regionNames[bird.lastSeenRegion] ?? bird.lastSeenRegion;
  return name;
}
