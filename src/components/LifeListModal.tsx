import { useEffect, useMemo, useState } from 'react';
import { Feather, X } from 'lucide-react';
import { getBirdStatusMeta, type BirdCard, type BirdDataset } from '../game/birds';
import type { LifeListState } from '../game/lifeList';
import type { Tier } from '../game/types';
import { BirdPhoto } from './BirdPhoto';

interface LifeListModalProps {
  dataset: BirdDataset;
  lifeList: LifeListState;
  onSelectBird: (bird: BirdCard) => void;
  onClose: () => void;
}

const LEVELS: readonly Tier[] = [1, 2, 3, 4, 5];

export function LifeListModal({
  dataset,
  lifeList,
  onSelectBird,
  onClose,
}: LifeListModalProps) {
  const [levelFilter, setLevelFilter] = useState<'all' | Tier>('all');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'earned' | 'unseen'
  >('all');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const discoveredTotal = useMemo(
    () => dataset.all.filter((b) => Boolean(lifeList.entries[b.code])).length,
    [dataset.all, lifeList.entries]
  );

  const filteredBirds = useMemo(() => {
    return dataset.all.filter((bird) => {
      if (levelFilter !== 'all' && bird.level !== levelFilter) return false;
      const earned = Boolean(lifeList.entries[bird.code]);
      if (statusFilter === 'earned' && !earned) return false;
      if (statusFilter === 'unseen' && earned) return false;
      return true;
    });
  }, [dataset.all, lifeList.entries, levelFilter, statusFilter]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="life-list-title"
      className="fixed inset-0 z-40 flex items-center justify-center p-2.5 sm:p-5 bg-[#1F150E]/65 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-3xl max-h-[88dvh] flex flex-col rounded-xl parchment-surface border border-[#7B6147]/55 shadow-[0_20px_50px_rgba(24,15,9,0.5)] text-ink overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-[#B8A58D]/70 shrink-0">
          <div>
            <h2
              id="life-list-title"
              className="font-display text-lg sm:text-xl font-semibold text-ink leading-tight"
            >
              Life List
            </h2>
            <p className="text-xs text-ink-muted tabular-nums">
              {discoveredTotal} of {dataset.all.length} birds logged
              {dataset.latestUpdatedAt && (
                <span>
                  {' '}
                  · {dataset.todayCodes.size} sighted today
                </span>
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close life list"
            className="w-8 h-8 rounded-full bg-[#D8CBB2]/80 hover:bg-[#CBBBA0] text-ink flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-2.5 border-b border-[#C6B69E]/55 bg-[#EAE0CC]/60 shrink-0">
          <div className="flex items-center gap-1 overflow-x-auto">
            <button
              type="button"
              onClick={() => setLevelFilter('all')}
              className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                levelFilter === 'all'
                  ? 'bg-accent text-[#FBF8F1]'
                  : 'bg-card/80 text-ink border border-[#C6B69E]/70 hover:border-accent'
              }`}
            >
              All
            </button>
            {LEVELS.map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => setLevelFilter(tier)}
                className={`px-2.5 py-1 rounded text-[11px] font-semibold tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                  levelFilter === tier
                    ? 'bg-accent text-[#FBF8F1]'
                    : 'bg-card/80 text-ink border border-[#C6B69E]/70 hover:border-accent'
                }`}
              >
                L{tier}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 text-[11px]">
            {(['all', 'earned', 'unseen'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setStatusFilter(mode)}
                className={`px-2 py-1 rounded font-medium capitalize transition-colors cursor-pointer ${
                  statusFilter === mode
                    ? 'bg-ink text-[#FBF8F1]'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {mode === 'unseen' ? 'Undiscovered' : mode}
              </button>
            ))}
          </div>
        </div>

        {/* Grid */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4">
          {filteredBirds.length === 0 ? (
            <div className="py-12 text-center text-sm text-ink-muted">
              No birds match these filters yet.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
              {filteredBirds.map((bird) => {
                const entry = lifeList.entries[bird.code];
                const statusMeta = getBirdStatusMeta(bird.status);

                if (entry) {
                  return (
                    <button
                      key={bird.code}
                      type="button"
                      onClick={() => onSelectBird(bird)}
                      className="group text-left rounded-lg overflow-hidden bg-card border border-[#B8A58D] hover:border-accent shadow-[0_2px_6px_rgba(46,32,22,0.08)] transition-all cursor-pointer flex flex-col"
                    >
                      <div className="relative h-24 w-full overflow-hidden bg-[#DDD0B8]">
                        <BirdPhoto
                          src={bird.imageUrl}
                          alt={bird.common}
                          className="w-full h-full group-hover:scale-[1.03] transition-transform duration-200"
                          iconClassName="w-6 h-6"
                        />
                        <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[#2E2016]/75 text-[#F6EFE2] text-[10px] font-semibold tabular-nums">
                          L{bird.level}
                        </span>
                        <span
                          className={`absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full border border-[#FBF8F1] ${statusMeta.dotClass}`}
                          title={statusMeta.label}
                        />
                      </div>
                      <div className="p-2 flex flex-col gap-0.5 flex-1">
                        <div className="text-xs font-semibold text-ink leading-tight line-clamp-1">
                          {bird.common}
                        </div>
                        <div className="text-[10px] text-ink-muted leading-tight line-clamp-1">
                          {bird.power.shortLabel}
                        </div>
                        <div className="text-[9px] text-ink-muted/80 tabular-nums mt-auto pt-0.5">
                          {new Date(entry.firstEarnedAt).toLocaleDateString(
                            undefined,
                            { month: 'short', day: 'numeric', year: '2-digit' }
                          )}
                          {entry.timesEarned > 1 ? ` · ×${entry.timesEarned}` : ''}
                        </div>
                      </div>
                    </button>
                  );
                }

                return (
                  <div
                    key={bird.code}
                    className="rounded-lg border border-dashed border-[#B8A58D]/75 bg-[#E6DAC4]/50 p-2.5 flex flex-col items-center justify-center text-center min-h-[146px] gap-1.5"
                  >
                    <Feather
                      className="w-5 h-5 text-[#9C8870]/60"
                      aria-hidden="true"
                    />
                    <div className="text-[11px] font-semibold text-ink-muted/80 tabular-nums">
                      L{bird.level} · {statusMeta.shortCode}
                    </div>
                    <div className="text-[10px] text-ink-muted/65">
                      Undiscovered
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
