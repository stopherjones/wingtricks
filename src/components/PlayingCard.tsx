import type { CSSProperties } from 'react';
import type { Card, Suit } from '../game/types';
import { SUIT_META } from '../game/rules';

interface SuitIconProps {
  suit: Suit;
  className?: string;
}

/**
 * Custom bird-themed field-guide suit silhouettes:
 * - hearts   -> Chicks   (Orange, directional chick profile)
 * - diamonds -> Eggs     (Orange, upright speckled egg)
 * - spades   -> Feathers (Deep Brown, diagonal plume with quill)
 * - clubs    -> Nests    (Deep Brown, wide woven bowl with eggs)
 */
export function SuitIcon({ suit, className = 'w-4 h-4' }: SuitIconProps) {
  switch (suit) {
    case 'hearts':
      // Chicks
      return (
        <svg
          viewBox="0 0 24 24"
          className={className}
          fill="currentColor"
          fillRule="evenodd"
          aria-hidden="true"
        >
          <path d="M14.2 4.2c2.1 0 3.9 1.5 4.2 3.5l2.5 1.1-2.4 1.3c-.1 3.7-2.6 7.9-7.4 7.9-4.1 0-7.2-2.6-7.6-6.2L1.8 9.9c2.2-.3 3.7.2 4.8 1.2 1.2-.5 2.4-.7 3.6-.7.1-3.5 1.8-6.2 4-6.2zm1.1 3.1a1 1 0 1 0 0 2 1 1 0 0 0 0-2zM9.2 18.2h1.6v2.6H9.2v-2.6zm4.2 0H15v2.6h-1.6v-2.6z" />
        </svg>
      );
    case 'diamonds':
      // Eggs
      return (
        <svg
          viewBox="0 0 24 24"
          className={className}
          fill="currentColor"
          fillRule="evenodd"
          aria-hidden="true"
        >
          <path d="M12 2.4c-4.3 0-7.4 6.1-7.4 11.4 0 4.4 3.2 7.8 7.4 7.8s7.4-3.4 7.4-7.8c0-5.3-3.1-11.4-7.4-11.4zm-2.3 9.2a1.15 1.15 0 1 0 0 2.3 1.15 1.15 0 0 0 0-2.3zm4.8-2.2a1 1 0 1 0 0 2 1 1 0 0 0 0-2zm-1.1 6.1a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z" />
        </svg>
      );
    case 'spades':
      // Feathers
      return (
        <svg
          viewBox="0 0 24 24"
          className={className}
          fill="currentColor"
          fillRule="evenodd"
          aria-hidden="true"
        >
          <path d="M19.9 3.1c-4.8-.6-10.3 2.5-13.2 7.3-.9 1.5-1.5 3.1-1.9 4.7l-1.9 4.8 1.5 1 2.2-4c1.7-.4 3.4-1.1 5-2.1 2.4-1.5 4.4-3.7 5.7-6.1l-3-.1 3.7-1.6c.8-1.3 1.4-2.6 1.9-3.9zm-3.2 3.1L8.1 14.8l-.9-.8 8.6-8.7.9.9z" />
        </svg>
      );
    case 'clubs':
      // Nests
      return (
        <svg
          viewBox="0 0 24 24"
          className={className}
          fill="currentColor"
          aria-hidden="true"
        >
          {/* Two little eggs tucked in the nest */}
          <ellipse cx="9.6" cy="9.2" rx="2.5" ry="3.3" transform="rotate(-12 9.6 9.2)" />
          <ellipse cx="14.5" cy="9.4" rx="2.4" ry="3.2" transform="rotate(14 14.5 9.4)" />
          {/* Woven bowl base */}
          <path d="M2.2 12.2c0-.7.6-1.2 1.3-1.1 2.6.4 5.5.7 8.5.7s5.9-.3 8.5-.7c.7-.1 1.3.4 1.3 1.1-.4 4.7-4.5 8-9.8 8s-9.4-3.3-9.8-8zm3.7 1.8c.1.4.4.7.8.7 1.7.2 3.5.3 5.3.3s3.6-.1 5.3-.3c.4 0 .7-.3.8-.7h-12.2zm1.8 2.6c1.3.4 2.8.6 4.3.6s3-.2 4.3-.6H7.7z" />
        </svg>
      );
  }
}

export type CardSlotRole = 'opp' | 'trump' | 'center' | 'hand';

interface PlayingCardProps {
  card?: Card;
  faceDown?: boolean;
  role?: CardSlotRole;
  playable?: boolean;
  dimmed?: boolean;
  selected?: boolean;
  highlightWinner?: boolean;
  trumpBadge?: boolean;
  onClick?: () => void;
  className?: string;
}

const ROLE_WIDTH_VAR: Record<CardSlotRole, string> = {
  opp: 'var(--card-w-opp)',
  trump: 'var(--card-w-trump)',
  center: 'var(--card-w-center)',
  hand: 'var(--card-w-hand)',
};

export function PlayingCard({
  card,
  faceDown = false,
  role = 'hand',
  playable = false,
  dimmed = false,
  selected = false,
  highlightWinner = false,
  trumpBadge = false,
  onClick,
  className = '',
}: PlayingCardProps) {
  const widthStyle: CSSProperties = { width: ROLE_WIDTH_VAR[role] };
  const baseBox =
    'playing-card-frame relative rounded-md sm:rounded-lg select-none shrink-0 transition-transform duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none motion-reduce:transform-none';

  if (faceDown || !card) {
    return (
      <div
        style={widthStyle}
        className={`${baseBox} bg-card p-[3px] sm:p-1 shadow-[0_5px_12px_rgba(46,32,22,0.28)] border border-card-edge ${className}`}
        aria-label="Face-down card"
      >
        <div className="w-full h-full rounded-[4px] sm:rounded-[5px] card-back-pattern border border-[#3E2F24]/50" />
      </div>
    );
  }

  const meta = SUIT_META[card.suit];
  const suitColor = meta.isOrange ? 'text-suit-orange' : 'text-suit-brown';
  const isFaceCard =
    card.rank === 'J' || card.rank === 'Q' || card.rank === 'K';

  const interactiveClasses = playable
    ? 'cursor-pointer hover:-translate-y-2 hover:shadow-[0_12px_22px_rgba(46,32,22,0.3)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:-translate-y-2 active:translate-y-0'
    : 'cursor-default';

  const stateClasses = [
    selected
      ? '-translate-y-2.5 ring-2 ring-accent shadow-[0_0_18px_rgba(180,105,30,0.35),0_10px_20px_rgba(46,32,22,0.28)]'
      : highlightWinner
        ? 'ring-2 ring-accent shadow-[0_0_22px_rgba(180,105,30,0.38),0_8px_18px_rgba(46,32,22,0.28)]'
        : 'shadow-[0_5px_12px_rgba(46,32,22,0.22)]',
    dimmed ? 'opacity-45' : 'opacity-100',
    trumpBadge ? 'ring-1 ring-accent/70' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const content = (
    <>
      <div
        className={`absolute top-[6%] left-[7%] flex flex-col items-center leading-none ${suitColor}`}
      >
        <span className="text-[clamp(11px,20cqw,22px)] font-bold tracking-tight tabular-nums">
          {card.rank}
        </span>
        <SuitIcon
          suit={card.suit}
          className="w-[clamp(9px,16cqw,18px)] h-[clamp(9px,16cqw,18px)] mt-[6%]"
        />
      </div>

      <div
        className={`absolute inset-0 flex items-center justify-center ${suitColor}`}
      >
        {isFaceCard ? (
          <div className="flex flex-col items-center justify-center w-[50%] h-[48%] rounded-[5cqw] border border-current/25">
            <span className="font-display text-[clamp(11px,23cqw,25px)] font-semibold leading-none">
              {card.rank}
            </span>
            <SuitIcon
              suit={card.suit}
              className="w-[clamp(10px,19cqw,22px)] h-[clamp(10px,19cqw,22px)] mt-[6%] opacity-95"
            />
          </div>
        ) : (
          <SuitIcon
            suit={card.suit}
            className="w-[clamp(18px,40cqw,46px)] h-[clamp(18px,40cqw,46px)]"
          />
        )}
      </div>

      <div
        className={`absolute bottom-[6%] right-[7%] flex flex-col items-center leading-none rotate-180 ${suitColor}`}
      >
        <span className="text-[clamp(11px,20cqw,22px)] font-bold tracking-tight tabular-nums">
          {card.rank}
        </span>
        <SuitIcon
          suit={card.suit}
          className="w-[clamp(9px,16cqw,18px)] h-[clamp(9px,16cqw,18px)] mt-[6%]"
        />
      </div>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        style={widthStyle}
        onClick={onClick}
        disabled={!playable}
        aria-label={`${card.rank} of ${meta.label}${playable ? '' : ' (must follow suit)'}`}
        className={`${baseBox} bg-card border border-card-edge text-left ${interactiveClasses} ${stateClasses} ${className}`}
      >
        {content}
      </button>
    );
  }

  return (
    <div
      style={widthStyle}
      className={`${baseBox} bg-card border border-card-edge ${stateClasses} ${className}`}
      aria-label={`${card.rank} of ${meta.label}`}
    >
      {content}
    </div>
  );
}
