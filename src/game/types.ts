import type { BirdCard } from './birds';

export type Suit = 'clubs' | 'diamonds' | 'hearts' | 'spades';

export type CardColor = 'orange' | 'brown';

export type Rank =
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '10'
  | 'J'
  | 'Q'
  | 'K'
  | 'A';

export type Tier = 1 | 2 | 3 | 4 | 5;

export type PlayerId = 'player' | 'computer';

export type HandPhase =
  | 'PRE_TRICK_PAUSE'
  | 'BIDDING'
  | 'PLAYER_TURN'
  | 'COMPUTER_TURN'
  | 'TRICK_COMPLETE'
  | 'BETWEEN_TRICKS'
  | 'HAND_COMPLETE';

export interface Card {
  readonly id: string;
  readonly suit: Suit;
  readonly rank: Rank;
  readonly value: number;
}

export interface TrickPlay {
  readonly by: PlayerId;
  readonly card: Card;
}

export interface CompletedTrick {
  readonly number: number;
  readonly leader: PlayerId;
  readonly plays: readonly TrickPlay[];
  readonly winner: PlayerId;
  readonly playerPoints: number;
  readonly trumpSuitUsed: Suit | null;
  readonly reversedRanks: boolean;
  readonly forcedWinner: PlayerId | null;
  readonly reverseLeadOnLoss: boolean;
  readonly playerHadSuitBreak: boolean;
}

export interface HandResult {
  readonly playerWon: boolean;
  readonly playerBid: number | null;
  readonly restrictionName: string | null;
  readonly playerTricks: number;
  readonly playerPoints: number;
  readonly computerTricks: number;
}

export type PowerCategory =
  | 'deck'
  | 'trump'
  | 'multiplier'
  | 'control'
  | 'hand';

export type PowerEffect =
  | { kind: 'drawDiscard'; drawCount: number; discardCount: number }
  | { kind: 'redrawSuit'; suit: Suit }
  | { kind: 'redrawColor'; color: CardColor }
  | { kind: 'redrawLow'; count: number }
  | { kind: 'redrawHigh'; count: number }
  | { kind: 'swapLowestWithDeckTop' }
  | { kind: 'swapWithTrumpCard' }
  | { kind: 'peekComputer'; count: number }
  | { kind: 'setTrumpSuit'; suit: Suit }
  | { kind: 'chooseTrumpSuit' }
  | { kind: 'flipNewTrump' }
  | { kind: 'rotateTrump' }
  | { kind: 'noTrumps' }
  | { kind: 'suitMultiplier'; suit: Suit; multiplier: number }
  | { kind: 'colorMultiplier'; color: CardColor; multiplier: number }
  | { kind: 'nextTrickMultiplier'; multiplier: number }
  | { kind: 'trumpMultiplier'; multiplier: number }
  | { kind: 'faceMultiplier'; multiplier: number }
  | { kind: 'setNextLeader'; leader: PlayerId }
  | { kind: 'forceNextTrickWinner'; winner: PlayerId }
  | { kind: 'reverseLeadOnLossNextTrick' }
  | { kind: 'reverseRanksNextTrick' }
  | { kind: 'suitBreakNextTrick' }
  | { kind: 'trumpLockNextTrick' }
  | { kind: 'boostLowest'; delta: number }
  | { kind: 'boostChosenCard'; delta: number; toAce?: boolean }
  | { kind: 'dropHighestToTwo' }
  | { kind: 'reSuitChosenToTrump' }
  | { kind: 'reSuitChosenToMostCommon' }
  | { kind: 'restoreLife'; amount: number };

export interface PowerDef {
  readonly id: string;
  readonly tier: Tier;
  readonly name: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly category: PowerCategory;
  readonly effect: PowerEffect;
}

export interface PowerChip {
  readonly instanceId: string;
  readonly def: PowerDef;
  readonly bird: BirdCard | null;
}

export interface ActiveModifiers {
  readonly suitMultipliers: Partial<Record<Suit, number>>;
  readonly colorMultipliers: Partial<Record<CardColor, number>>;
  readonly trumpMultiplier: number | null;
  readonly faceMultiplier: number | null;
  readonly nextTrickMultiplier: number | null;
  readonly noTrumps: boolean;
  readonly reverseRanksNextTrick: boolean;
  readonly reverseLeadOnLossNextTrick: boolean;
  readonly forcedNextTrickWinner: PlayerId | null;
  readonly suitBreakNextTrick: boolean;
  readonly trumpLockNextTrick: boolean;
  readonly nextLeaderOverride: PlayerId | null;
  readonly revealedComputerCardIds: readonly string[];
}

export type PendingPowerChoice =
  | {
      readonly type: 'discard';
      readonly chipInstanceId: string;
      readonly def: PowerDef;
      readonly count: number;
      readonly drawnIds: readonly string[];
    }
  | {
      readonly type: 'chooseTrumpSuit';
      readonly chipInstanceId: string;
      readonly def: PowerDef;
    }
  | {
      readonly type: 'chooseHandCard';
      readonly chipInstanceId: string;
      readonly def: PowerDef;
      readonly prompt: string;
      readonly action:
        | 'boost'
        | 'boostToAce'
        | 'reSuitTrump'
        | 'reSuitCommon'
        | 'swapWithTrump';
      readonly delta?: number;
    };

export type RestrictionCategory = 'count' | 'slot' | 'card' | 'score';

export interface RestrictionEvalContext {
  readonly tricks: readonly CompletedTrick[];
  readonly playerTricks: number;
  readonly computerTricks: number;
  readonly playerPoints: number;
}

export interface RestrictionDef {
  readonly id: string;
  readonly tier: Tier;
  readonly name: string;
  readonly description: string;
  readonly category: RestrictionCategory;
  readonly usesEffectiveScore?: boolean;
  readonly minTricks?: number;
  readonly maxTricks?: number;
  readonly exactTricks?: number;
  readonly evaluate: (ctx: RestrictionEvalContext) => boolean;
}

export interface RuleSet {
  readonly id: string;
  readonly name: string;
  readonly handSize: number;
  readonly minBid: number;
  readonly maxBid: number;
  createDeck(): Card[];
  initialLeader(): PlayerId;
  selectTrump(remainingDeck: readonly Card[]): {
    trumpCard: Card;
    trumpSuit: Suit;
  };
  getLegalMoves(
    hand: readonly Card[],
    currentTrick: readonly TrickPlay[],
    trumpSuit: Suit | null,
    options?: { suitBreak?: boolean; trumpLocked?: boolean }
  ): Card[];
  resolveTrickWinner(
    plays: readonly TrickPlay[],
    trumpSuit: Suit | null,
    options?: { reverseRanks?: boolean; forcedWinner?: PlayerId | null }
  ): PlayerId;
  nextLeader(
    trickWinner: PlayerId,
    currentLeader: PlayerId,
    options?: { reverseLeadOnLoss?: boolean }
  ): PlayerId;
  isPlayerBidMet(playerPoints: number, playerBid: number): boolean;
  sortHand(hand: readonly Card[], trumpSuit: Suit | null): Card[];
}

export interface HandState {
  readonly ruleSetId: string;
  readonly handNumber: number;
  readonly deck: readonly Card[];
  readonly trumpCard: Card;
  readonly trumpSuit: Suit | null;
  readonly hands: Record<PlayerId, readonly Card[]>;
  readonly playerBid: number | null;
  readonly restriction: RestrictionDef | null;
  readonly encounterBird: BirdCard | null;
  readonly biddingRewards: {
    readonly l1: BirdCard;
    readonly l2: BirdCard;
  } | null;
  readonly modifiers: ActiveModifiers;
  readonly pendingChoice: PendingPowerChoice | null;
  readonly lastNotice: string | null;
  readonly currentTrick: readonly TrickPlay[];
  readonly trickHistory: readonly CompletedTrick[];
  readonly tricksWon: Record<PlayerId, number>;
  readonly playerPoints: number;
  readonly leader: PlayerId;
  readonly turn: PlayerId;
  readonly lastTrickWinner: PlayerId | null;
  readonly voidsClearedAfterTrick: number;
  readonly phase: HandPhase;
  readonly result: HandResult | null;
}

export interface RunState {
  readonly handNumber: number;
  readonly lives: number;
  readonly maxLives: number;
  readonly handsCleared: number;
  readonly chips: readonly PowerChip[];
  readonly lastEarnedChip: PowerChip | null;
  readonly usedBirdCodes: readonly string[];
  readonly lastEncounterLevel: Tier | null;
  readonly runOver: boolean;
  readonly hand: HandState;
}

/**
 * Redacted view passed to AI strategies. Structurally omits the player's
 * hidden hand and the unseen deck order so fair opponents cannot peek.
 */
export interface PublicGameView {
  readonly computerHand: readonly Card[];
  readonly trumpCard: Card;
  readonly trumpSuit: Suit | null;
  readonly playerHandCount: number;
  readonly playerBid: number | null;
  readonly restriction: RestrictionDef | null;
  readonly modifiers: ActiveModifiers;
  readonly currentTrick: readonly TrickPlay[];
  readonly trickHistory: readonly CompletedTrick[];
  readonly voidsClearedAfterTrick: number;
  readonly tricksWon: Record<PlayerId, number>;
  readonly playerPoints: number;
  readonly leader: PlayerId;
  readonly turn: PlayerId;
  readonly totalTricks: number;
  readonly ruleSet: RuleSet;
}
