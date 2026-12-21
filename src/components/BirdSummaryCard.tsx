import { Info } from 'lucide-react';
import { getBirdStatusMeta, type BirdCard } from '../game/birds';
import { BirdPhoto } from './BirdPhoto';

interface EncounterBirdSummaryProps {
  bird: BirdCard;
  onInspect: (bird: BirdCard) => void;
}

/**
 * Compact active-hand bird card shown during Hand 2+. Displays the bird
 * thumbnail, level, restriction goal, and reward power without crowding the
 * trick area. Tapping opens the full field-guide popup.
 */
export function EncounterBirdSummary({
  bird,
  onInspect,
}: EncounterBirdSummaryProps) {
  const statusMeta = getBirdStatusMeta(bird.status);

  return (
    <button
      type="button"
      onClick={() => onInspect(bird)}
      title={`Inspect ${bird.common}`}
      className="group flex items-center gap-2 sm:gap-2.5 pl-1 pr-2.5 sm:pr-3 py-1 rounded-lg bg-card/90 hover:bg-card border border-[#B8A58D]/90 hover:border-accent shadow-[0_2px_6px_rgba(46,32,22,0.08)] transition-all text-left max-w-full sm:max-w-xl cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <div className="relative w-9 h-9 sm:w-11 sm:h-11 rounded-md overflow-hidden shrink-0 border border-[#C6B69E]/70">
        <BirdPhoto
          src={bird.imageUrl}
          alt={bird.common}
          eager
          className="w-full h-full"
          iconClassName="w-4 h-4"
        />
        <span
          className={`absolute bottom-0.5 right-0.5 w-2 h-2 rounded-full border border-[#FBF8F1] ${statusMeta.dotClass}`}
          aria-hidden="true"
        />
      </div>

      <div className="min-w-0 flex-1 leading-tight">
        <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-ink">
          <span className="font-semibold text-accent tabular-nums shrink-0">
            L{bird.level}
          </span>
          <span className="font-semibold truncate">{bird.restriction.name}</span>
          <span className="hidden md:inline text-ink-muted truncate font-normal">
            — {bird.restriction.description}
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] text-ink-muted mt-0.5">
          <span className="font-medium text-ink/85 truncate">
            {bird.common}
          </span>
          <span aria-hidden="true" className="text-ink/25">
            ·
          </span>
          <span className="text-accent/90 font-medium truncate">
            Win: {bird.power.shortLabel}
          </span>
        </div>
      </div>

      <Info
        className="w-3.5 h-3.5 text-ink-muted/70 group-hover:text-accent shrink-0 transition-colors"
        aria-hidden="true"
      />
    </button>
  );
}

interface RewardBirdSummaryProps {
  bird: BirdCard;
  label: string;
  emphasis?: boolean;
  onInspect: (bird: BirdCard) => void;
}

/**
 * Compact Hand 1 reward card showing the L1 (±1 bid) or L2 (exact bid) bird
 * you can earn on the opening round. Tapping opens the full field-guide popup.
 */
export function RewardBirdSummary({
  bird,
  label,
  emphasis = false,
  onInspect,
}: RewardBirdSummaryProps) {
  const statusMeta = getBirdStatusMeta(bird.status);

  return (
    <button
      type="button"
      onClick={() => onInspect(bird)}
      title={`Inspect ${bird.common}`}
      className={`group flex items-center gap-2 pl-1 pr-2 py-1 rounded-lg bg-card/90 hover:bg-card border shadow-[0_2px_6px_rgba(46,32,22,0.08)] transition-all text-left min-w-0 max-w-[168px] sm:max-w-[205px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
        emphasis
          ? 'border-accent/65 hover:border-accent'
          : 'border-[#B8A58D]/90 hover:border-accent'
      }`}
    >
      <div className="relative w-8 h-8 sm:w-10 sm:h-10 rounded-md overflow-hidden shrink-0 border border-[#C6B69E]/70">
        <BirdPhoto
          src={bird.imageUrl}
          alt={bird.common}
          eager
          className="w-full h-full"
          iconClassName="w-4 h-4"
        />
        <span
          className={`absolute bottom-0.5 right-0.5 w-2 h-2 rounded-full border border-[#FBF8F1] ${statusMeta.dotClass}`}
          aria-hidden="true"
        />
      </div>

      <div className="min-w-0 flex-1 leading-tight">
        <div
          className={`text-[9px] sm:text-[10px] font-semibold uppercase tracking-wide tabular-nums whitespace-nowrap ${
            emphasis ? 'text-accent' : 'text-ink-muted'
          }`}
        >
          {label}
        </div>
        <div className="text-[11px] sm:text-xs font-semibold text-ink truncate">
          {bird.common}
        </div>
        <div className="text-[10px] text-ink-muted truncate">
          {bird.power.shortLabel}
        </div>
      </div>
    </button>
  );
}
