import type {
  Card,
  CardColor,
  PlayerId,
  Rank,
  RuleSet,
  Suit,
  TrickPlay,
} from './types';

export const SUITS: readonly Suit[] = ['clubs', 'diamonds', 'hearts', 'spades'];

export const RANKS: readonly Rank[] = [
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'J',
  'Q',
  'K',
  'A',
];

export const SUIT_META: Record<
  Suit,
  { symbol: string; label: string; shortLabel: string; isOrange: boolean }
> = {
  clubs: { symbol: 'Nests', label: 'Nests', shortLabel: 'Nest', isOrange: false },
  diamonds: { symbol: 'Eggs', label: 'Eggs', shortLabel: 'Egg', isOrange: true },
  hearts: { symbol: 'Chicks', label: 'Chicks', shortLabel: 'Chick', isOrange: true },
  spades: { symbol: 'Feathers', label: 'Feathers', shortLabel: 'Feather', isOrange: false },
};

const BASE_SUIT_ORDER: readonly Suit[] = ['spades', 'hearts', 'clubs', 'diamonds'];

export function getCardColor(suit: Suit): CardColor {
  return suit === 'hearts' || suit === 'diamonds' ? 'orange' : 'brown';
}

export function valueToRank(value: number): Rank {
  const clamped = Math.max(2, Math.min(14, Math.round(value)));
  return RANKS[clamped - 2];
}

export function createStandardDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    RANKS.forEach((rank, idx) => {
      deck.push({
        id: `${rank}-${suit}`,
        suit,
        rank,
        value: idx + 2, // 2..14 (Ace high)
      });
    });
  }
  return deck;
}

export function compareCardsInTrick(
  challenger: Card,
  currentBest: Card,
  leadSuit: Suit,
  trumpSuit: Suit | null,
  reverseRanks = false
): number {
  const challengerTrump = trumpSuit !== null && challenger.suit === trumpSuit;
  const bestTrump = trumpSuit !== null && currentBest.suit === trumpSuit;

  if (challengerTrump !== bestTrump) {
    return challengerTrump ? 1 : -1;
  }

  const challengerLead = challenger.suit === leadSuit;
  const bestLead = currentBest.suit === leadSuit;

  if (challengerLead !== bestLead) {
    return challengerLead ? 1 : -1;
  }

  if (challenger.suit !== currentBest.suit) {
    return 0;
  }

  return reverseRanks
    ? currentBest.value - challenger.value
    : challenger.value - currentBest.value;
}

export const STANDARD_FIVE_CARD_RULES: RuleSet = {
  id: 'standard-five-card',
  name: 'Standard Five-Card Call',
  handSize: 5,
  minBid: 0,
  maxBid: 5,

  createDeck: createStandardDeck,

  initialLeader: () => 'computer',

  selectTrump(remainingDeck) {
    const trumpCard = remainingDeck[0];
    return { trumpCard, trumpSuit: trumpCard.suit };
  },

  getLegalMoves(
    hand: readonly Card[],
    currentTrick: readonly TrickPlay[],
    trumpSuit: Suit | null,
    options?: { suitBreak?: boolean; trumpLocked?: boolean }
  ): Card[] {
    let candidates: Card[];
    if (currentTrick.length === 0 || options?.suitBreak) {
      candidates = [...hand];
    } else {
      const leadSuit = currentTrick[0].card.suit;
      const matching = hand.filter((card) => card.suit === leadSuit);
      candidates = matching.length > 0 ? matching : [...hand];
    }

    if (options?.trumpLocked && trumpSuit !== null) {
      const nonTrump = candidates.filter((card) => card.suit !== trumpSuit);
      if (nonTrump.length > 0) {
        return nonTrump;
      }
    }

    return candidates;
  },

  resolveTrickWinner(
    plays: readonly TrickPlay[],
    trumpSuit: Suit | null,
    options?: { reverseRanks?: boolean; forcedWinner?: PlayerId | null }
  ): PlayerId {
    if (options?.forcedWinner) {
      return options.forcedWinner;
    }

    const leadSuit = plays[0].card.suit;
    let best = plays[0];
    for (let i = 1; i < plays.length; i += 1) {
      const play = plays[i];
      if (
        compareCardsInTrick(
          play.card,
          best.card,
          leadSuit,
          trumpSuit,
          options?.reverseRanks ?? false
        ) > 0
      ) {
        best = play;
      }
    }
    return best.by;
  },

  nextLeader(
    trickWinner: PlayerId,
    _currentLeader: PlayerId,
    options?: { reverseLeadOnLoss?: boolean }
  ): PlayerId {
    if (options?.reverseLeadOnLoss && trickWinner === 'computer') {
      return 'player';
    }
    return trickWinner;
  },

  isPlayerBidMet(playerPoints: number, playerBid: number): boolean {
    return Math.abs(playerPoints - playerBid) <= 1;
  },

  sortHand(hand: readonly Card[], trumpSuit: Suit | null): Card[] {
    const suitRank = (suit: Suit) => {
      if (trumpSuit !== null && suit === trumpSuit) {
        return BASE_SUIT_ORDER.length;
      }
      return BASE_SUIT_ORDER.indexOf(suit);
    };

    return [...hand].sort((a, b) => {
      const suitDiff = suitRank(a.suit) - suitRank(b.suit);
      if (suitDiff !== 0) return suitDiff;
      return b.value - a.value;
    });
  },
};
