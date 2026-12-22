export interface LifeListEntry {
  readonly firstEarnedAt: string;
  readonly timesEarned: number;
}

export interface LifeListStats {
  /** Most hands won within a single run, across all runs. */
  readonly mostHandsWonInRun: number;
}

export interface LifeListState {
  readonly entries: Readonly<Record<string, LifeListEntry>>;
  readonly stats: LifeListStats;
}

const STORAGE_KEY = 'five-feathers:life-list:v1';

export function createEmptyLifeList(): LifeListState {
  return { entries: {}, stats: { mostHandsWonInRun: 0 } };
}

export function loadLifeList(): LifeListState {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createEmptyLifeList();
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyLifeList();
    const parsed = JSON.parse(raw) as {
      entries?: Record<string, LifeListEntry>;
      stats?: Partial<LifeListStats>;
    };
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
    const best = parsed.stats?.mostHandsWonInRun;
    return {
      entries,
      stats: {
        mostHandsWonInRun: typeof best === 'number' && best > 0 ? best : 0,
      },
    };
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
    ...state,
    entries: {
      ...state.entries,
      [birdCode]: nextEntry,
    },
  };
}

/** Raises the best-run record if this run's hands won beats it. */
export function recordHandsWonInRun(state: LifeListState, handsWon: number): LifeListState {
  if (handsWon <= state.stats.mostHandsWonInRun) return state;
  return { ...state, stats: { ...state.stats, mostHandsWonInRun: handsWon } };
}

export function countWonBirds(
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
