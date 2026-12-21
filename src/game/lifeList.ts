export interface LifeListEntry {
  readonly firstEarnedAt: string;
  readonly timesEarned: number;
}

export interface LifeListState {
  readonly entries: Readonly<Record<string, LifeListEntry>>;
}

const STORAGE_KEY = 'five-feathers:life-list:v1';

export function createEmptyLifeList(): LifeListState {
  return { entries: {} };
}

export function loadLifeList(): LifeListState {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createEmptyLifeList();
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyLifeList();
    const parsed = JSON.parse(raw) as { entries?: Record<string, LifeListEntry> };
    if (!parsed || typeof parsed.entries !== 'object' || parsed.entries === null) {
      return createEmptyLifeList();
    }
    const entries: Record<string, LifeListEntry> = {};
    for (const [code, val] of Object.entries(parsed.entries)) {
      if (
        val &&
        typeof val.firstEarnedAt === 'string' &&
        typeof val.timesEarned === 'number' &&
        val.timesEarned > 0
      ) {
        entries[code] = {
          firstEarnedAt: val.firstEarnedAt,
          timesEarned: val.timesEarned,
        };
      }
    }
    return { entries };
  } catch {
    return createEmptyLifeList();
  }
}

export function saveLifeList(state: LifeListState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private-mode errors safely.
  }
}

export function recordBirdEarned(
  state: LifeListState,
  birdCode: string,
  earnedAt: string = new Date().toISOString()
): LifeListState {
  const existing = state.entries[birdCode];
  const nextEntry: LifeListEntry = existing
    ? {
        firstEarnedAt: existing.firstEarnedAt,
        timesEarned: existing.timesEarned + 1,
      }
    : {
        firstEarnedAt: earnedAt,
        timesEarned: 1,
      };
  return {
    entries: {
      ...state.entries,
      [birdCode]: nextEntry,
    },
  };
}

export function countDiscoveredBirds(
  state: LifeListState,
  eligibleCodes?: ReadonlySet<string>
): number {
  if (!eligibleCodes) return Object.keys(state.entries).length;
  let count = 0;
  for (const code of Object.keys(state.entries)) {
    if (eligibleCodes.has(code)) count += 1;
  }
  return count;
}
