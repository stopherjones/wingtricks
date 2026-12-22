import type { BirdDataset } from './birds';
import { POWER_CATALOG, RESTRICTION_CATALOG } from './catalog';
import type { RunState } from './types';

const RUN_KEY = 'five-feathers:run:v1';
const FORMAT_VERSION = 1;

function storage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

// JSON cannot hold functions (RestrictionDef.evaluate) or the large bird and
// power objects, so those are stored as references and rebuilt on load.
function serializeRun(run: RunState): string {
  return JSON.stringify({ v: FORMAT_VERSION, run }, (_key, value) => {
    if (value && typeof value === 'object') {
      if (typeof value.evaluate === 'function') {
        return { __restriction: value.id };
      }
      if ('inTodaySightings' in value && 'code' in value) {
        return { __bird: value.code };
      }
      if ('effect' in value && 'shortLabel' in value && 'id' in value) {
        return { __power: value.id };
      }
    }
    return value;
  });
}

function parseRun(raw: string, dataset: BirdDataset): RunState | null {
  const parsed = JSON.parse(raw, (_key, value) => {
    if (value && typeof value === 'object') {
      if ('__restriction' in value) {
        const found = RESTRICTION_CATALOG.find((r) => r.id === value.__restriction);
        if (!found) throw new Error('unknown restriction');
        return found;
      }
      if ('__power' in value) {
        const found = POWER_CATALOG.find((p) => p.id === value.__power);
        if (!found) throw new Error('unknown power');
        return found;
      }
      if ('__bird' in value) {
        const found = dataset.byCode.get(value.__bird);
        if (!found) throw new Error('bird no longer in dataset');
        return found;
      }
    }
    return value;
  });
  if (!parsed || parsed.v !== FORMAT_VERSION || !parsed.run) return null;
  return parsed.run as RunState;
}

/** Returns the saved run, or null if none or it can't be rebuilt. */
export function loadSavedRun(dataset: BirdDataset): RunState | null {
  try {
    const store = storage();
    const raw = store?.getItem(RUN_KEY);
    if (!raw) return null;
    const run = parseRun(raw, dataset);
    if (!run || run.runOver) return null;
    return run;
  } catch {
    // Unreadable or stale save: start a fresh run instead.
    return null;
  }
}

export function saveRun(run: RunState): void {
  try {
    const store = storage();
    if (!store) return;
    if (run.runOver) {
      store.removeItem(RUN_KEY);
      return;
    }
    store.setItem(RUN_KEY, serializeRun(run));
  } catch {
    // Quota or private-mode errors: the game still works without saving.
  }
}
