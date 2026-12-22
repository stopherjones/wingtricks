import { useEffect } from 'react';
import { ExternalLink, MapPin, Sparkles, Target, X } from 'lucide-react';
import {
  formatGlobalCount,
  formatSightingRegion,
  getBirdStatusMeta,
  type BirdCard,
} from '../game/birds';
import { BirdPhoto } from './BirdPhoto';
import { WorldMap } from './WorldMap';

interface BirdDetailModalProps {
  bird: BirdCard;
  /** Set when this opens at the start of a hand. */
  intro?: { isNewBird: boolean };
  regionNames: Readonly<Record<string, string>>;
  earnedDate?: string | null;
  onClose: () => void;
}

export function BirdDetailModal({
  bird,
  intro,
  regionNames,
  earnedDate,
  onClose,
}: BirdDetailModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const statusMeta = getBirdStatusMeta(bird.status);
  const regionLabel = formatSightingRegion(bird, regionNames);
  const formattedEarned = earnedDate
    ? new Date(earnedDate).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bird-detail-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#1F150E]/65 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-xl parchment-surface border border-[#7B6147]/55 shadow-[0_20px_50px_rgba(24,15,9,0.5)] text-ink"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Photo Header */}
        <div className="relative h-52 sm:h-60 w-full overflow-hidden bg-[#DDD0B8] border-b border-[#B8A58D]/70">
          <BirdPhoto
            src={bird.imageUrl}
            alt={bird.common}
            eager
            className="w-full h-full object-center"
            iconClassName="w-10 h-10"
          />

          <button
            type="button"
            onClick={onClose}
            aria-label="Close bird details"
            className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-[#2E2016]/70 hover:bg-[#2E2016]/90 text-[#F6EFE2] flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F6EFE2]"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="absolute bottom-2.5 left-3 flex items-center gap-1.5">
            <span className="px-2 py-0.5 rounded bg-[#2E2016]/80 text-[#F6EFE2] text-xs font-semibold tabular-nums">
              L{bird.level}
            </span>
            <span
              className={`px-2 py-0.5 rounded border text-[11px] font-semibold backdrop-blur-[2px] bg-[#FBF8F1]/90 ${statusMeta.badgeClass}`}
            >
              {statusMeta.shortCode} · {statusMeta.label}
            </span>
          </div>
        </div>

        {/* Content Body */}
        <div className="p-4 sm:p-5 flex flex-col gap-3.5">
          {intro && (
            <div className="flex flex-wrap gap-1.5">
              <span className="px-2 py-0.5 rounded bg-[#2E2016] text-[#F6EFE2] text-[10px] font-semibold uppercase tracking-wide">
                New Hand
              </span>
              {intro.isNewBird && (
                <span className="px-2 py-0.5 rounded bg-[#B85021] text-[#FBF8F1] text-[10px] font-semibold uppercase tracking-wide">
                  New Bird sighted
                </span>
              )}
            </div>
          )}
          <div>
            <div className="flex items-start justify-between gap-2">
              <h2
                id="bird-detail-title"
                className="font-display text-xl sm:text-2xl font-semibold leading-tight text-ink"
              >
                {bird.common}
              </h2>
              {bird.inTodaySightings && (
                <span className="text-[10px] font-medium uppercase tracking-wide text-[#5E7347] shrink-0 pt-1">
                  Today
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-ink-muted italic font-display mt-0.5">
              {bird.scientific}
              {bird.family && (
                <span className="not-italic font-sans text-ink-muted/90">
                  {' '}
                  · {bird.family}
                </span>
              )}
            </p>
          </div>

          <p className="text-xs sm:text-sm text-ink leading-relaxed">
            {bird.description}
          </p>

          {/* Assigned Restriction & Power */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="rounded-lg bg-card/90 border border-[#C6B69E]/80 p-2.5">
              <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                <Target className="w-3 h-3 text-accent" aria-hidden="true" />
                <span>Restriction · L{bird.restriction.tier}</span>
              </div>
              <div className="text-xs sm:text-sm font-semibold text-ink mt-1">
                {bird.restriction.name}
              </div>
              <p className="text-[11px] text-ink-muted leading-snug mt-0.5">
                {bird.restriction.description}
              </p>
            </div>

            <div className="rounded-lg bg-card/90 border border-accent/40 p-2.5">
              <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-accent">
                <Sparkles className="w-3 h-3" aria-hidden="true" />
                <span>Reward Power · L{bird.power.tier}</span>
              </div>
              <div className="text-xs sm:text-sm font-semibold text-ink mt-1">
                {bird.power.name}
              </div>
              <p className="text-[11px] text-ink-muted leading-snug mt-0.5">
                {bird.power.description}
              </p>
            </div>
          </div>

          {/* Field Stats */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#C6B69E]/60 text-[11px] sm:text-xs text-ink-muted tabular-nums">
            <div>
              <span className="font-semibold text-ink">
                {formatGlobalCount(bird.globalCount)}
              </span>{' '}
              sightings{bird.globalCountYear ? ` (${bird.globalCountYear})` : ''}
            </div>
            {formattedEarned && (
              <div className="text-[#41532E] font-medium">
                Logged {formattedEarned}
              </div>
            )}
          </div>

          {(bird.lastSeenAt || regionLabel) && (
            <div className="flex items-start gap-1.5 text-[11px] text-ink-muted leading-snug">
              <MapPin
                className="w-3.5 h-3.5 shrink-0 mt-0.5 text-ink-muted/80"
                aria-hidden="true"
              />
              <span>
                Last seen{' '}
                {bird.lastSeenAt ? (
                  <strong className="font-medium text-ink">
                    {bird.lastSeenAt}
                  </strong>
                ) : null}
                {regionLabel ? ` · ${regionLabel}` : ''}
                {bird.lastSeenLocation && bird.lastSeenLocation !== regionLabel
                  ? ` — ${bird.lastSeenLocation}`
                  : ''}
              </span>
            </div>
          )}

          {bird.lastSeenLat != null && bird.lastSeenLng != null && (
            <WorldMap
              lat={bird.lastSeenLat}
              lng={bird.lastSeenLng}
              label="Last seen"
            />
          )}

          {/* Footer Actions */}
          <div className="flex items-center justify-between gap-3 pt-1">
            <a
              href={bird.wikipediaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:text-accent-hover underline underline-offset-2"
            >
              <span>Wikipedia</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-md text-xs font-semibold bg-accent text-[#FBF8F1] hover:bg-accent-hover transition-colors cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
