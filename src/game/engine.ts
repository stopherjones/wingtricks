import {
  BUNDLED_BIRD_DATASET,
  drawBirdForLevel,
  drawFuzzyEncounterBird,
  type BirdCard,
  type BirdDataset,
} from './birds';
import {
  getRewardTierForHand,
  pickRandomPowerForTier,
  pickRandomRestrictionForHand,
} from './catalog';
import { SUITS, SUIT_META, getCardColor, valueToRank } from './rules';
import type {
  ActiveModifiers,
  Card,
  CompletedTrick,
  HandState,
  PlayerId,
  PowerChip,
  PublicGameView,
  RestrictionDef,
  RuleSet,
  RunState,
  Suit,
  Tier,
} from './types';

let chipSeq = 1;
let cardModSeq = 1;

function nextChipId(): string {
  chipSeq += 1;
  return `chip-${chipSeq}`;
}

function nextCardModSuffix(): string {
  cardModSeq += 1;
  return `m${cardModSeq}`;
}

function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function otherPlayer(player: PlayerId): PlayerId {
  return player === 'player' ? 'computer' : 'player';
}

export function createEmptyModifiers(): ActiveModifiers {
  return {
    suitMultipliers: {},
    colorMultipliers: {},
    trumpMultiplier: null,
    faceMultiplier: null,
    nextTrickMultiplier: null,
    noTrumps: false,
    reverseRanksNextTrick: false,
    reverseLeadOnLossNextTrick: false,
    forcedNextTrickWinner: null,
    suitBreakNextTrick: false,
    trumpLockNextTrick: false,
    nextLeaderOverride: null,
    revealedComputerCardIds: [],
  };
}

export function computeTrickPlayerPoints(
  winner: PlayerId,
  playerCard: Card,
  trumpSuit: Suit | null,
  modifiers: ActiveModifiers
): number {
  if (winner !== 'player') return 0;

  let points = 1;
  const suitMult = modifiers.suitMultipliers[playerCard.suit];
  if (suitMult !== undefined) points *= suitMult;

  const colorMult = modifiers.colorMultipliers[getCardColor(playerCard.suit)];
  if (colorMult !== undefined) points *= colorMult;

  if (
    trumpSuit !== null &&
    playerCard.suit === trumpSuit &&
    modifiers.trumpMultiplier !== null
  ) {
    points *= modifiers.trumpMultiplier;
  }

  if (playerCard.value >= 11 && modifiers.faceMultiplier !== null) {
    points *= modifiers.faceMultiplier;
  }

  if (modifiers.nextTrickMultiplier !== null) {
    points *= modifiers.nextTrickMultiplier;
  }

  return points;
}

export function hasActiveMultipliers(modifiers: ActiveModifiers): boolean {
  return (
    Object.keys(modifiers.suitMultipliers).length > 0 ||
    Object.keys(modifiers.colorMultipliers).length > 0 ||
    modifiers.trumpMultiplier !== null ||
    modifiers.faceMultiplier !== null ||
    modifiers.nextTrickMultiplier !== null
  );
}

function appendUsedCodes(
  existing: readonly string[],
  codes: readonly string[]
): string[] {
  const seen = new Set(existing);
  const next = [...existing];
  for (const code of codes) {
    if (!seen.has(code)) {
      seen.add(code);
      next.push(code);
    }
  }
  return next;
}

export interface DealHandOptions {
  readonly fixedRestriction?: RestrictionDef | null;
  readonly fixedEncounterBird?: BirdCard | null;
  readonly fixedBiddingRewards?: {
    readonly l1: BirdCard;
    readonly l2: BirdCard;
  } | null;
  readonly dataset?: BirdDataset;
  readonly usedBirdCodes?: readonly string[];
  readonly lastEncounterLevel?: Tier | null;
}

export function dealHand(
  ruleSet: RuleSet,
  handNumber = 1,
  hasChips = false,
  rng: () => number = Math.random,
  options: DealHandOptions = {}
): HandState {
  const shuffled = shuffle(ruleSet.createDeck(), rng);
  const computerCards: Card[] = [];
  const playerCards: Card[] = [];

  let cursor = 0;
  for (let i = 0; i < ruleSet.handSize; i += 1) {
    playerCards.push(shuffled[cursor++]);
    computerCards.push(shuffled[cursor++]);
  }

  const remainingDeck = shuffled.slice(cursor);
  const { trumpCard, trumpSuit } = ruleSet.selectTrump(remainingDeck);
  const sortedPlayer = ruleSet.sortHand(playerCards, trumpSuit);
  const sortedComputer = ruleSet.sortHand(computerCards, trumpSuit);
  const firstLeader = ruleSet.initialLeader();

  const dataset = options.dataset ?? BUNDLED_BIRD_DATASET;
  const usedSet = new Set(options.usedBirdCodes ?? []);

  let biddingRewards: { readonly l1: BirdCard; readonly l2: BirdCard } | null =
    null;
  let encounterBird: BirdCard | null = null;
  let restriction: RestrictionDef | null = null;

  if (options.fixedRestriction !== undefined) {
    restriction = options.fixedRestriction;
    encounterBird = options.fixedEncounterBird ?? null;
  } else if (handNumber <= 1) {
    if (options.fixedBiddingRewards) {
      biddingRewards = options.fixedBiddingRewards;
    } else if (dataset.all.length > 0) {
      const l1 = drawBirdForLevel(dataset, 1, usedSet, new Set(), rng);
      const l2 = drawBirdForLevel(
        dataset,
        2,
        usedSet,
        new Set([l1.code]),
        rng
      );
      biddingRewards = { l1, l2 };
    }
    restriction = null;
    encounterBird = null;
  } else {
    if (options.fixedEncounterBird) {
      encounterBird = options.fixedEncounterBird;
    } else if (dataset.all.length > 0) {
      encounterBird = drawFuzzyEncounterBird(
        dataset,
        handNumber,
        options.lastEncounterLevel ?? null,
        usedSet,
        new Set(),
        rng
      );
    }
    restriction = encounterBird ? encounterBird.restriction : null;
  }

  const initialPhase =
    restriction === null
      ? 'BIDDING'
      : hasChips
        ? 'PRE_TRICK_PAUSE'
        : firstLeader === 'computer'
          ? 'COMPUTER_TURN'
          : 'PLAYER_TURN';

  return {
    ruleSetId: ruleSet.id,
    handNumber,
    deck: remainingDeck,
    trumpCard,
    trumpSuit,
    hands: {
      player: sortedPlayer,
      computer: sortedComputer,
    },
    playerBid: null,
    restriction,
    encounterBird,
    biddingRewards,
    modifiers: createEmptyModifiers(),
    pendingChoice: null,
    lastNotice: null,
    currentTrick: [],
    trickHistory: [],
    tricksWon: {
      player: 0,
      computer: 0,
    },
    playerPoints: 0,
    leader: firstLeader,
    turn: firstLeader,
    lastTrickWinner: null,
    voidsClearedAfterTrick: 0,
    phase: initialPhase,
    result: null,
  };
}

export function createInitialRun(
  ruleSet: RuleSet,
  rng: () => number = Math.random,
  dataset: BirdDataset = BUNDLED_BIRD_DATASET
): RunState {
  const hand = dealHand(ruleSet, 1, false, rng, { dataset });
  const initialCodes = hand.biddingRewards
    ? [hand.biddingRewards.l1.code, hand.biddingRewards.l2.code]
    : [];

  return {
    handNumber: 1,
    lives: 3,
    maxLives: 3,
    handsCleared: 0,
    chips: [],
    lastEarnedChip: null,
    usedBirdCodes: initialCodes,
    lastEncounterLevel: null,
    runOver: false,
    hand,
  };
}

export function submitBid(
  state: HandState,
  bid: number,
  ruleSet: RuleSet,
  hasChips = false
): HandState {
  if (state.phase !== 'BIDDING') return state;
  if (bid < ruleSet.minBid || bid > ruleSet.maxBid) return state;

  const firstLeader =
    state.modifiers.nextLeaderOverride ?? ruleSet.initialLeader();
  return {
    ...state,
    playerBid: bid,
    leader: firstLeader,
    turn: firstLeader,
    phase: hasChips
      ? 'PRE_TRICK_PAUSE'
      : firstLeader === 'computer'
        ? 'COMPUTER_TURN'
        : 'PLAYER_TURN',
  };
}

export function getUpcomingLeader(
  state: HandState,
  ruleSet: RuleSet
): PlayerId {
  if (state.modifiers.nextLeaderOverride !== null) {
    return state.modifiers.nextLeaderOverride;
  }
  if (state.phase === 'PRE_TRICK_PAUSE') {
    return ruleSet.initialLeader();
  }
  const lastTrick = state.trickHistory[state.trickHistory.length - 1];
  if (!lastTrick) {
    return ruleSet.initialLeader();
  }
  return ruleSet.nextLeader(lastTrick.winner, lastTrick.leader, {
    reverseLeadOnLoss: lastTrick.reverseLeadOnLoss,
  });
}

export function startActiveTrick(
  state: HandState,
  ruleSet: RuleSet
): HandState {
  if (
    state.phase !== 'PRE_TRICK_PAUSE' &&
    state.phase !== 'BETWEEN_TRICKS'
  ) {
    return state;
  }
  if (state.pendingChoice !== null) return state;

  const nextLeader = getUpcomingLeader(state, ruleSet);

  return {
    ...state,
    currentTrick: [],
    leader: nextLeader,
    turn: nextLeader,
    lastTrickWinner: null,
    lastNotice: null,
    modifiers: {
      ...state.modifiers,
      nextLeaderOverride: null,
    },
    phase: nextLeader === 'computer' ? 'COMPUTER_TURN' : 'PLAYER_TURN',
  };
}

export function getLegalMovesForPlayer(
  state: HandState,
  player: PlayerId,
  ruleSet: RuleSet
): Card[] {
  const effectiveTrump = state.modifiers.noTrumps ? null : state.trumpSuit;
  return ruleSet.getLegalMoves(
    state.hands[player],
    state.currentTrick,
    effectiveTrump,
    {
      suitBreak: player === 'player' && state.modifiers.suitBreakNextTrick,
      trumpLocked: state.modifiers.trumpLockNextTrick,
    }
  );
}

export function playCard(
  state: HandState,
  player: PlayerId,
  cardId: string,
  ruleSet: RuleSet
): HandState {
  const expectedPhase = player === 'player' ? 'PLAYER_TURN' : 'COMPUTER_TURN';
  if (state.phase !== expectedPhase || state.turn !== player) {
    return state;
  }

  const legalMoves = getLegalMovesForPlayer(state, player, ruleSet);
  const chosenCard = legalMoves.find((card) => card.id === cardId);
  if (!chosenCard) {
    return state;
  }

  const nextHand = state.hands[player].filter((card) => card.id !== cardId);
  const nextTrick = [...state.currentTrick, { by: player, card: chosenCard }];
  const nextHands: Record<PlayerId, readonly Card[]> = {
    ...state.hands,
    [player]: nextHand,
  };

  if (nextTrick.length < 2) {
    const nextTurn = otherPlayer(player);
    return {
      ...state,
      hands: nextHands,
      currentTrick: nextTrick,
      turn: nextTurn,
      phase: nextTurn === 'computer' ? 'COMPUTER_TURN' : 'PLAYER_TURN',
    };
  }

  const effectiveTrump = state.modifiers.noTrumps ? null : state.trumpSuit;
  const trickWinner = ruleSet.resolveTrickWinner(nextTrick, effectiveTrump, {
    reverseRanks: state.modifiers.reverseRanksNextTrick,
    forcedWinner: state.modifiers.forcedNextTrickWinner,
  });

  const playerCard = nextTrick.find((p) => p.by === 'player')!.card;
  const pointsGained = computeTrickPlayerPoints(
    trickWinner,
    playerCard,
    effectiveTrump,
    state.modifiers
  );

  const completed: CompletedTrick = {
    number: state.trickHistory.length + 1,
    leader: state.leader,
    plays: nextTrick,
    winner: trickWinner,
    playerPoints: pointsGained,
    trumpSuitUsed: effectiveTrump,
    reversedRanks: state.modifiers.reverseRanksNextTrick,
    forcedWinner: state.modifiers.forcedNextTrickWinner,
    reverseLeadOnLoss: state.modifiers.reverseLeadOnLossNextTrick,
    playerHadSuitBreak: state.modifiers.suitBreakNextTrick,
  };

  // Clear one-trick modifiers after the trick finishes
  const clearedModifiers: ActiveModifiers = {
    ...state.modifiers,
    nextTrickMultiplier: null,
    reverseRanksNextTrick: false,
    reverseLeadOnLossNextTrick: false,
    forcedNextTrickWinner: null,
    suitBreakNextTrick: false,
    trumpLockNextTrick: false,
  };

  return {
    ...state,
    hands: nextHands,
    currentTrick: nextTrick,
    trickHistory: [...state.trickHistory, completed],
    tricksWon: {
      ...state.tricksWon,
      [trickWinner]: state.tricksWon[trickWinner] + 1,
    },
    playerPoints: state.playerPoints + pointsGained,
    modifiers: clearedModifiers,
    lastTrickWinner: trickWinner,
    phase: 'TRICK_COMPLETE',
  };
}

export function advanceAfterTrick(
  run: RunState,
  ruleSet: RuleSet,
  rng: () => number = Math.random
): RunState {
  const state = run.hand;
  if (state.phase !== 'TRICK_COMPLETE' || !state.lastTrickWinner) {
    return run;
  }

  const handOver =
    state.trickHistory.length >= ruleSet.handSize ||
    (state.hands.player.length === 0 && state.hands.computer.length === 0);

  if (handOver) {
    const playerWon = state.restriction
      ? state.restriction.evaluate({
          tricks: state.trickHistory,
          playerTricks: state.tricksWon.player,
          computerTricks: state.tricksWon.computer,
          playerPoints: state.playerPoints,
        })
      : ruleSet.isPlayerBidMet(state.playerPoints, state.playerBid ?? 0);

    const nextHandState: HandState = {
      ...state,
      currentTrick: [],
      pendingChoice: null,
      phase: 'HAND_COMPLETE',
      result: {
        playerWon,
        playerBid: state.playerBid,
        restrictionName: state.restriction?.name ?? null,
        playerTricks: state.tricksWon.player,
        playerPoints: state.playerPoints,
        computerTricks: state.tricksWon.computer,
      },
    };

    if (playerWon) {
      let earnedBird: BirdCard | null = null;
      if (state.restriction === null && state.biddingRewards) {
        const isExact = state.playerPoints === (state.playerBid ?? 0);
        earnedBird = isExact
          ? state.biddingRewards.l2
          : state.biddingRewards.l1;
      } else if (state.encounterBird) {
        earnedBird = state.encounterBird;
      }

      const earnedDef = earnedBird
        ? earnedBird.power
        : pickRandomPowerForTier(
            state.restriction === null
              ? state.playerPoints === (state.playerBid ?? 0)
                ? 2
                : 1
              : getRewardTierForHand(run.handNumber),
            rng
          );

      const earnedChip: PowerChip = {
        instanceId: nextChipId(),
        def: earnedDef,
        bird: earnedBird,
      };
      return {
        ...run,
        handsCleared: run.handsCleared + 1,
        chips: [...run.chips, earnedChip],
        lastEarnedChip: earnedChip,
        hand: nextHandState,
      };
    }

    const nextLives = Math.max(0, run.lives - 1);
    return {
      ...run,
      lives: nextLives,
      lastEarnedChip: null,
      runOver: nextLives <= 0,
      hand: nextHandState,
    };
  }

  // If the player has unused chips, pause between tricks so they can spend any!
  if (run.chips.length > 0) {
    return {
      ...run,
      hand: {
        ...state,
        currentTrick: [],
        lastNotice: null,
        phase: 'BETWEEN_TRICKS',
      },
    };
  }

  const lastTrick = state.trickHistory[state.trickHistory.length - 1];
  const nextLeader =
    state.modifiers.nextLeaderOverride ??
    ruleSet.nextLeader(lastTrick.winner, lastTrick.leader, {
      reverseLeadOnLoss: lastTrick.reverseLeadOnLoss,
    });

  return {
    ...run,
    hand: {
      ...state,
      currentTrick: [],
      leader: nextLeader,
      turn: nextLeader,
      lastTrickWinner: null,
      lastNotice: null,
      modifiers: {
        ...state.modifiers,
        nextLeaderOverride: null,
      },
      phase: nextLeader === 'computer' ? 'COMPUTER_TURN' : 'PLAYER_TURN',
    },
  };
}

export function proceedAfterHand(
  run: RunState,
  ruleSet: RuleSet,
  rng: () => number = Math.random,
  dataset: BirdDataset = BUNDLED_BIRD_DATASET
): RunState {
  if (run.runOver) {
    return createInitialRun(ruleSet, rng, dataset);
  }
  const wonPrevious = Boolean(run.hand.result?.playerWon);
  const nextHandNumber = wonPrevious ? run.handNumber + 1 : run.handNumber;
  const prevEncounterLevel =
    run.hand.encounterBird?.level ?? run.lastEncounterLevel;

  const nextHand = dealHand(
    ruleSet,
    nextHandNumber,
    run.chips.length > 0,
    rng,
    wonPrevious
      ? {
          dataset,
          usedBirdCodes: run.usedBirdCodes,
          lastEncounterLevel: prevEncounterLevel,
        }
      : {
          dataset,
          usedBirdCodes: run.usedBirdCodes,
          lastEncounterLevel: prevEncounterLevel,
          fixedBiddingRewards: run.hand.biddingRewards,
          fixedEncounterBird: run.hand.encounterBird,
          fixedRestriction:
            run.hand.encounterBird === null && run.hand.restriction !== null
              ? run.hand.restriction
              : undefined,
        }
  );

  const newlyDrawnCodes = nextHand.encounterBird
    ? [nextHand.encounterBird.code]
    : nextHand.biddingRewards
      ? [nextHand.biddingRewards.l1.code, nextHand.biddingRewards.l2.code]
      : [];

  return {
    ...run,
    handNumber: nextHandNumber,
    lastEarnedChip: null,
    usedBirdCodes: appendUsedCodes(run.usedBirdCodes, newlyDrawnCodes),
    lastEncounterLevel:
      wonPrevious && run.hand.encounterBird
        ? run.hand.encounterBird.level
        : run.lastEncounterLevel,
    hand: nextHand,
  };
}

function drawFromDeck(
  deck: readonly Card[],
  count: number
): { drawn: Card[]; remaining: Card[] } {
  // Deck index 0 is the face-up trump card; draw from index 1 onward first
  const reserve = deck.slice(1);
  const actualCount = Math.min(count, reserve.length);
  const drawn = reserve.slice(0, actualCount);
  const remaining = deck.length > 0 ? [deck[0], ...reserve.slice(actualCount)] : [];
  return { drawn, remaining };
}

function consumeChip(chips: readonly PowerChip[], instanceId: string): PowerChip[] {
  return chips.filter((c) => c.instanceId !== instanceId);
}

function isPauseAllowedForChips(state: HandState): boolean {
  return (
    state.pendingChoice === null &&
    (state.phase === 'PRE_TRICK_PAUSE' ||
      state.phase === 'BETWEEN_TRICKS' ||
      state.phase === 'BIDDING')
  );
}

export function activatePowerChip(
  run: RunState,
  chipInstanceId: string,
  ruleSet: RuleSet,
  rng: () => number = Math.random
): RunState {
  const chip = run.chips.find((c) => c.instanceId === chipInstanceId);
  const state = run.hand;
  if (!chip || !isPauseAllowedForChips(state)) return run;

  const { def } = chip;
  const { effect } = def;
  const effectiveTrump = state.modifiers.noTrumps ? null : state.trumpSuit;

  switch (effect.kind) {
    case 'drawDiscard': {
      const { drawn, remaining } = drawFromDeck(state.deck, effect.drawCount);
      if (drawn.length === 0) {
        return {
          ...run,
          hand: { ...state, lastNotice: 'Deck is empty' },
        };
      }
      const nextHand = ruleSet.sortHand(
        [...state.hands.player, ...drawn],
        effectiveTrump
      );
      return {
        ...run,
        chips: consumeChip(run.chips, chipInstanceId),
        hand: {
          ...state,
          deck: remaining,
          hands: { ...state.hands, player: nextHand },
          pendingChoice: {
            type: 'discard',
            chipInstanceId,
            def,
            count: drawn.length,
            drawnIds: drawn.map((c) => c.id),
          },
          lastNotice: `Drew ${drawn.length} — discard ${drawn.length}`,
        },
      };
    }

    case 'redrawSuit': {
      const matching = state.hands.player.filter((c) => c.suit === effect.suit);
      if (matching.length === 0) {
        return {
          ...run,
          hand: {
            ...state,
            lastNotice: `No ${SUIT_META[effect.suit].label} to discard`,
          },
        };
      }
      const kept = state.hands.player.filter((c) => c.suit !== effect.suit);
      const { drawn, remaining } = drawFromDeck(state.deck, matching.length);
      const nextHand = ruleSet.sortHand([...kept, ...drawn], effectiveTrump);
      return {
        ...run,
        chips: consumeChip(run.chips, chipInstanceId),
        hand: {
          ...state,
          deck: remaining,
          hands: { ...state.hands, player: nextHand },
          lastNotice: `Redrew ${drawn.length} ${SUIT_META[effect.suit].label}`,
        },
      };
    }

    case 'redrawColor': {
      const matching = state.hands.player.filter(
        (c) => getCardColor(c.suit) === effect.color
      );
      if (matching.length === 0) {
        return {
          ...run,
          hand: {
            ...state,
            lastNotice: `No ${effect.color} cards to discard`,
          },
        };
      }
      const kept = state.hands.player.filter(
        (c) => getCardColor(c.suit) !== effect.color
      );
      const { drawn, remaining } = drawFromDeck(state.deck, matching.length);
      const nextHand = ruleSet.sortHand([...kept, ...drawn], effectiveTrump);
      return {
        ...run,
        chips: consumeChip(run.chips, chipInstanceId),
        hand: {
          ...state,
          deck: remaining,
          hands: { ...state.hands, player: nextHand },
          lastNotice: `Redrew ${drawn.length} ${effect.color} cards`,
        },
      };
    }

    case 'redrawLow':
    case 'redrawHigh': {
      if (state.hands.player.length === 0) return run;
      const ordered = [...state.hands.player].sort((a, b) =>
        effect.kind === 'redrawLow' ? a.value - b.value : b.value - a.value
      );
      const droppedIds = new Set(
        ordered.slice(0, effect.count).map((c) => c.id)
      );
      const kept = state.hands.player.filter((c) => !droppedIds.has(c.id));
      const { drawn, remaining } = drawFromDeck(state.deck, droppedIds.size);
      const nextHand = ruleSet.sortHand([...kept, ...drawn], effectiveTrump);
      return {
        ...run,
        chips: consumeChip(run.chips, chipInstanceId),
        hand: {
          ...state,
          deck: remaining,
          hands: { ...state.hands, player: nextHand },
          lastNotice: `Cycled ${drawn.length} ${effect.kind === 'redrawLow' ? 'lowest' : 'highest'}`,
        },
      };
    }

    case 'swapLowestWithDeckTop': {
      if (state.hands.player.length === 0 || state.deck.length < 2) return run;
      const lowest = [...state.hands.player].sort((a, b) => a.value - b.value)[0];
      const topUnderTrump = state.deck[1];
      const nextHand = ruleSet.sortHand(
        state.hands.player.map((c) => (c.id === lowest.id ? topUnderTrump : c)),
        effectiveTrump
      );
      const nextDeck = [state.deck[0], ...state.deck.slice(2), lowest];
      return {
        ...run,
        chips: consumeChip(run.chips, chipInstanceId),
        hand: {
          ...state,
          deck: nextDeck,
          hands: { ...state.hands, player: nextHand },
          lastNotice: `Swapped ${lowest.rank} ${SUIT_META[lowest.suit].shortLabel} for ${topUnderTrump.rank} ${SUIT_META[topUnderTrump.suit].shortLabel}`,
        },
      };
    }

    case 'swapWithTrumpCard': {
      if (state.hands.player.length === 0) return run;
      return {
        ...run,
        hand: {
          ...state,
          pendingChoice: {
            type: 'chooseHandCard',
            chipInstanceId,
            def,
            prompt: `Pick a card to swap with ${state.trumpCard.rank} ${SUIT_META[state.trumpCard.suit].shortLabel}`,
            action: 'swapWithTrump',
          },
        },
      };
    }

    case 'peekComputer': {
      const hidden = state.hands.computer.filter(
        (c) => !state.modifiers.revealedComputerCardIds.includes(c.id)
      );
      if (hidden.length === 0) {
        return {
          ...run,
          hand: { ...state, lastNotice: 'All computer cards are already revealed' },
        };
      }
      const picked = shuffle(hidden, rng)
        .slice(0, effect.count)
        .map((c) => c.id);
      return {
        ...run,
        chips: consumeChip(run.chips, chipInstanceId),
        hand: {
          ...state,
          modifiers: {
            ...state.modifiers,
            revealedComputerCardIds: [
              ...state.modifiers.revealedComputerCardIds,
              ...picked,
            ],
          },
          lastNotice: `Revealed ${picked.length} computer ${picked.length === 1 ? 'card' : 'cards'}`,
        },
      };
    }

    case 'setTrumpSuit': {
      const nextHand = ruleSet.sortHand(state.hands.player, effect.suit);
      const nextComp = ruleSet.sortHand(state.hands.computer, effect.suit);
      return {
        ...run,
        chips: consumeChip(run.chips, chipInstanceId),
        hand: {
          ...state,
          trumpSuit: effect.suit,
          hands: { player: nextHand, computer: nextComp },
          modifiers: { ...state.modifiers, noTrumps: false },
          lastNotice: `Trumps are now ${SUIT_META[effect.suit].label}`,
        },
      };
    }

    case 'chooseTrumpSuit': {
      return {
        ...run,
        hand: {
          ...state,
          pendingChoice: {
            type: 'chooseTrumpSuit',
            chipInstanceId,
            def,
          },
        },
      };
    }

    case 'flipNewTrump': {
      if (state.deck.length < 2) return run;
      const newTrump = state.deck[1];
      const nextDeck = [...state.deck.slice(1), state.deck[0]];
      return {
        ...run,
        chips: consumeChip(run.chips, chipInstanceId),
        hand: {
          ...state,
          deck: nextDeck,
          trumpCard: newTrump,
          trumpSuit: newTrump.suit,
          hands: {
            player: ruleSet.sortHand(state.hands.player, newTrump.suit),
            computer: ruleSet.sortHand(state.hands.computer, newTrump.suit),
          },
          modifiers: { ...state.modifiers, noTrumps: false },
          lastNotice: `New trump: ${newTrump.rank} ${SUIT_META[newTrump.suit].label}`,
        },
      };
    }

    case 'rotateTrump': {
      const currentSuit = state.trumpSuit ?? state.trumpCard.suit;
      const nextSuit =
        SUITS[(SUITS.indexOf(currentSuit) + 1) % SUITS.length];
      return {
        ...run,
        chips: consumeChip(run.chips, chipInstanceId),
        hand: {
          ...state,
          trumpSuit: nextSuit,
          hands: {
            player: ruleSet.sortHand(state.hands.player, nextSuit),
            computer: ruleSet.sortHand(state.hands.computer, nextSuit),
          },
          modifiers: { ...state.modifiers, noTrumps: false },
          lastNotice: `Trumps shifted to ${SUIT_META[nextSuit].label}`,
        },
      };
    }

    case 'noTrumps': {
      return {
        ...run,
        chips: consumeChip(run.chips, chipInstanceId),
        hand: {
          ...state,
          modifiers: { ...state.modifiers, noTrumps: true },
          lastNotice: 'No trumps for the rest of this hand',
        },
      };
    }

    case 'suitMultiplier': {
      return {
        ...run,
        chips: consumeChip(run.chips, chipInstanceId),
        hand: {
          ...state,
          modifiers: {
            ...state.modifiers,
            suitMultipliers: {
              ...state.modifiers.suitMultipliers,
              [effect.suit]: effect.multiplier,
            },
          },
          lastNotice: `${SUIT_META[effect.suit].label} wins now count ×${effect.multiplier}`,
        },
      };
    }

    case 'colorMultiplier': {
      return {
        ...run,
        chips: consumeChip(run.chips, chipInstanceId),
        hand: {
          ...state,
          modifiers: {
            ...state.modifiers,
            colorMultipliers: {
              ...state.modifiers.colorMultipliers,
              [effect.color]: effect.multiplier,
            },
          },
          lastNotice: `${effect.color === 'orange' ? 'Orange' : 'Brown'} wins now count ×${effect.multiplier}`,
        },
      };
    }

    case 'nextTrickMultiplier': {
      return {
        ...run,
        chips: consumeChip(run.chips, chipInstanceId),
        hand: {
          ...state,
          modifiers: {
            ...state.modifiers,
            nextTrickMultiplier: effect.multiplier,
          },
          lastNotice: `Next trick counts ×${effect.multiplier}`,
        },
      };
    }

    case 'trumpMultiplier': {
      return {
        ...run,
        chips: consumeChip(run.chips, chipInstanceId),
        hand: {
          ...state,
          modifiers: {
            ...state.modifiers,
            trumpMultiplier: effect.multiplier,
          },
          lastNotice: `Trump wins now count ×${effect.multiplier}`,
        },
      };
    }

    case 'faceMultiplier': {
      return {
        ...run,
        chips: consumeChip(run.chips, chipInstanceId),
        hand: {
          ...state,
          modifiers: {
            ...state.modifiers,
            faceMultiplier: effect.multiplier,
          },
          lastNotice: `J–A wins now count ×${effect.multiplier}`,
        },
      };
    }

    case 'setNextLeader': {
      return {
        ...run,
        chips: consumeChip(run.chips, chipInstanceId),
        hand: {
          ...state,
          modifiers: {
            ...state.modifiers,
            nextLeaderOverride: effect.leader,
          },
          lastNotice:
            effect.leader === 'player'
              ? 'You will lead the next trick'
              : 'Computer will lead the next trick',
        },
      };
    }

    case 'forceNextTrickWinner': {
      return {
        ...run,
        chips: consumeChip(run.chips, chipInstanceId),
        hand: {
          ...state,
          modifiers: {
            ...state.modifiers,
            forcedNextTrickWinner: effect.winner,
          },
          lastNotice:
            effect.winner === 'player'
              ? 'You will win the next trick'
              : 'You will lose the next trick',
        },
      };
    }

    case 'reverseLeadOnLossNextTrick': {
      return {
        ...run,
        chips: consumeChip(run.chips, chipInstanceId),
        hand: {
          ...state,
          modifiers: {
            ...state.modifiers,
            reverseLeadOnLossNextTrick: true,
          },
          lastNotice: 'If you lose next trick, you lead after',
        },
      };
    }

    case 'reverseRanksNextTrick': {
      return {
        ...run,
        chips: consumeChip(run.chips, chipInstanceId),
        hand: {
          ...state,
          modifiers: {
            ...state.modifiers,
            reverseRanksNextTrick: true,
          },
          lastNotice: 'Ranks reversed next trick (2 high, A low)',
        },
      };
    }

    case 'suitBreakNextTrick': {
      return {
        ...run,
        chips: consumeChip(run.chips, chipInstanceId),
        hand: {
          ...state,
          modifiers: {
            ...state.modifiers,
            suitBreakNextTrick: true,
          },
          lastNotice: 'You may play any suit next trick',
        },
      };
    }

    case 'trumpLockNextTrick': {
      return {
        ...run,
        chips: consumeChip(run.chips, chipInstanceId),
        hand: {
          ...state,
          modifiers: {
            ...state.modifiers,
            trumpLockNextTrick: true,
          },
          lastNotice: 'Trumps locked next trick if avoidable',
        },
      };
    }

    case 'boostLowest': {
      if (state.hands.player.length === 0) return run;
      const lowest = [...state.hands.player].sort((a, b) => a.value - b.value)[0];
      const nextVal = Math.min(14, lowest.value + effect.delta);
      const nextRank = valueToRank(nextVal);
      const updated: Card = {
        ...lowest,
        value: nextVal,
        rank: nextRank,
      };
      return {
        ...run,
        chips: consumeChip(run.chips, chipInstanceId),
        hand: {
          ...state,
          hands: {
            ...state.hands,
            player: ruleSet.sortHand(
              state.hands.player.map((c) => (c.id === lowest.id ? updated : c)),
              effectiveTrump
            ),
          },
          lastNotice: `${lowest.rank} ${SUIT_META[lowest.suit].shortLabel} boosted to ${nextRank} ${SUIT_META[updated.suit].shortLabel}`,
        },
      };
    }

    case 'dropHighestToTwo': {
      if (state.hands.player.length === 0) return run;
      const highest = [...state.hands.player].sort((a, b) => b.value - a.value)[0];
      const updated: Card = { ...highest, value: 2, rank: '2' };
      return {
        ...run,
        chips: consumeChip(run.chips, chipInstanceId),
        hand: {
          ...state,
          hands: {
            ...state.hands,
            player: ruleSet.sortHand(
              state.hands.player.map((c) => (c.id === highest.id ? updated : c)),
              effectiveTrump
            ),
          },
          lastNotice: `${highest.rank} ${SUIT_META[highest.suit].shortLabel} dropped to 2 ${SUIT_META[updated.suit].shortLabel}`,
        },
      };
    }

    case 'boostChosenCard': {
      if (state.hands.player.length === 0) return run;
      return {
        ...run,
        hand: {
          ...state,
          pendingChoice: {
            type: 'chooseHandCard',
            chipInstanceId,
            def,
            prompt: effect.toAce
              ? 'Choose a card to promote to Ace'
              : `Choose a card to raise by +${effect.delta}`,
            action: effect.toAce ? 'boostToAce' : 'boost',
            delta: effect.delta,
          },
        },
      };
    }

    case 'reSuitChosenToTrump': {
      if (state.hands.player.length === 0 || effectiveTrump === null) {
        return {
          ...run,
          hand: { ...state, lastNotice: 'No active trump suit right now' },
        };
      }
      return {
        ...run,
        hand: {
          ...state,
          pendingChoice: {
            type: 'chooseHandCard',
            chipInstanceId,
            def,
            prompt: `Choose a card to convert to ${SUIT_META[effectiveTrump].label}`,
            action: 'reSuitTrump',
          },
        },
      };
    }

    case 'reSuitChosenToMostCommon': {
      if (state.hands.player.length === 0) return run;
      return {
        ...run,
        hand: {
          ...state,
          pendingChoice: {
            type: 'chooseHandCard',
            chipInstanceId,
            def,
            prompt: 'Choose a card to match your most common suit',
            action: 'reSuitCommon',
          },
        },
      };
    }

    case 'restoreLife': {
      if (run.lives >= run.maxLives) {
        return {
          ...run,
          hand: {
            ...state,
            lastNotice: `Already at max lives (${run.maxLives}/${run.maxLives})`,
          },
        };
      }
      const nextLives = Math.min(run.maxLives, run.lives + effect.amount);
      return {
        ...run,
        lives: nextLives,
        chips: consumeChip(run.chips, chipInstanceId),
        hand: {
          ...state,
          lastNotice: `Restored 1 life (${nextLives}/${run.maxLives})`,
        },
      };
    }
  }
}

export function resolvePendingDiscard(
  run: RunState,
  cardIdsToDiscard: readonly string[],
  ruleSet: RuleSet
): RunState {
  const pending = run.hand.pendingChoice;
  if (!pending || pending.type !== 'discard') return run;
  if (cardIdsToDiscard.length !== pending.count) return run;

  const dropSet = new Set(cardIdsToDiscard);
  const kept = run.hand.hands.player.filter((c) => !dropSet.has(c.id));
  const effectiveTrump = run.hand.modifiers.noTrumps ? null : run.hand.trumpSuit;

  return {
    ...run,
    hand: {
      ...run.hand,
      hands: {
        ...run.hand.hands,
        player: ruleSet.sortHand(kept, effectiveTrump),
      },
      pendingChoice: null,
      lastNotice: `Discarded ${pending.count} ${pending.count === 1 ? 'card' : 'cards'}`,
    },
  };
}

export function resolvePendingTrumpSuit(
  run: RunState,
  suit: Suit,
  ruleSet: RuleSet
): RunState {
  const pending = run.hand.pendingChoice;
  if (!pending || pending.type !== 'chooseTrumpSuit') return run;

  return {
    ...run,
    chips: consumeChip(run.chips, pending.chipInstanceId),
    hand: {
      ...run.hand,
      trumpSuit: suit,
      hands: {
        player: ruleSet.sortHand(run.hand.hands.player, suit),
        computer: ruleSet.sortHand(run.hand.hands.computer, suit),
      },
      modifiers: { ...run.hand.modifiers, noTrumps: false },
      pendingChoice: null,
      lastNotice: `Trumps are now ${SUIT_META[suit].label}`,
    },
  };
}

export function resolvePendingHandCard(
  run: RunState,
  cardId: string,
  ruleSet: RuleSet
): RunState {
  const state = run.hand;
  const pending = state.pendingChoice;
  if (!pending || pending.type !== 'chooseHandCard') return run;

  const target = state.hands.player.find((c) => c.id === cardId);
  if (!target) return run;

  const effectiveTrump = state.modifiers.noTrumps ? null : state.trumpSuit;

  if (pending.action === 'swapWithTrump') {
    const oldTrump = state.trumpCard;
    const nextHand = ruleSet.sortHand(
      state.hands.player.map((c) => (c.id === cardId ? oldTrump : c)),
      target.suit
    );
    const nextDeck = [target, ...state.deck.slice(1)];
    return {
      ...run,
      chips: consumeChip(run.chips, pending.chipInstanceId),
      hand: {
        ...state,
        deck: nextDeck,
        trumpCard: target,
        trumpSuit: target.suit,
        hands: {
          player: nextHand,
          computer: ruleSet.sortHand(state.hands.computer, target.suit),
        },
        modifiers: { ...state.modifiers, noTrumps: false },
        pendingChoice: null,
        lastNotice: `Swapped for ${oldTrump.rank} ${SUIT_META[oldTrump.suit].shortLabel} (trump now ${SUIT_META[target.suit].label})`,
      },
    };
  }

  let updatedCard: Card = target;
  let notice = '';

  if (pending.action === 'boost' || pending.action === 'boostToAce') {
    const nextVal =
      pending.action === 'boostToAce'
        ? 14
        : Math.min(14, target.value + (pending.delta ?? 2));
    const nextRank = valueToRank(nextVal);
    updatedCard = { ...target, value: nextVal, rank: nextRank };
    notice = `${target.rank} ${SUIT_META[target.suit].shortLabel} raised to ${nextRank} ${SUIT_META[updatedCard.suit].shortLabel}`;
  } else if (pending.action === 'reSuitTrump') {
    const suit = effectiveTrump ?? target.suit;
    updatedCard = {
      ...target,
      id: `${target.rank}-${suit}-${nextCardModSuffix()}`,
      suit,
    };
    notice = `${target.rank} ${SUIT_META[target.suit].shortLabel} became ${target.rank} ${SUIT_META[suit].shortLabel}`;
  } else if (pending.action === 'reSuitCommon') {
    const counts = new Map<Suit, number>();
    for (const c of state.hands.player) {
      counts.set(c.suit, (counts.get(c.suit) ?? 0) + 1);
    }
    let bestSuit: Suit = target.suit;
    let bestCount = -1;
    for (const [s, count] of counts.entries()) {
      if (count > bestCount) {
        bestCount = count;
        bestSuit = s;
      }
    }
    updatedCard = {
      ...target,
      id: `${target.rank}-${bestSuit}-${nextCardModSuffix()}`,
      suit: bestSuit,
    };
    notice = `${target.rank} ${SUIT_META[target.suit].shortLabel} converted to ${SUIT_META[bestSuit].label}`;
  }

  return {
    ...run,
    chips: consumeChip(run.chips, pending.chipInstanceId),
    hand: {
      ...state,
      hands: {
        ...state.hands,
        player: ruleSet.sortHand(
          state.hands.player.map((c) => (c.id === cardId ? updatedCard : c)),
          effectiveTrump
        ),
      },
      pendingChoice: null,
      lastNotice: notice,
    },
  };
}

export function cancelPendingPowerChoice(run: RunState): RunState {
  const pending = run.hand.pendingChoice;
  // Cannot cancel after cards were already drawn (prevents deck peeking)
  if (!pending || pending.type === 'discard') return run;
  return {
    ...run,
    hand: {
      ...run.hand,
      pendingChoice: null,
    },
  };
}

export function sacrificeLifeRedrawRestriction(
  run: RunState,
  rng: () => number = Math.random,
  dataset: BirdDataset = BUNDLED_BIRD_DATASET
): RunState {
  const state = run.hand;
  if (
    run.lives <= 1 ||
    state.restriction === null ||
    state.pendingChoice !== null ||
    state.phase === 'HAND_COMPLETE' ||
    state.phase === 'TRICK_COMPLETE'
  ) {
    return run;
  }

  if (state.encounterBird && dataset.all.length > 0) {
    const usedSet = new Set(run.usedBirdCodes);
    const excludeSet = new Set([state.encounterBird.code]);
    const nextBird = drawBirdForLevel(
      dataset,
      state.encounterBird.level,
      usedSet,
      excludeSet,
      rng
    );
    return {
      ...run,
      lives: run.lives - 1,
      usedBirdCodes: appendUsedCodes(run.usedBirdCodes, [nextBird.code]),
      hand: {
        ...state,
        encounterBird: nextBird,
        restriction: nextBird.restriction,
        lastNotice: `Spent 1 life — new bird: ${nextBird.common} (${nextBird.restriction.name})`,
      },
    };
  }

  const nextRestriction = pickRandomRestrictionForHand(
    state.restriction.tier,
    state.restriction.id,
    rng
  );

  return {
    ...run,
    lives: run.lives - 1,
    hand: {
      ...state,
      restriction: nextRestriction,
      lastNotice: `Spent 1 life — new restriction: ${nextRestriction.name}`,
    },
  };
}

export function sacrificeLifeRedrawHand(
  run: RunState,
  ruleSet: RuleSet,
  rng: () => number = Math.random
): RunState {
  const state = run.hand;
  if (
    run.lives <= 1 ||
    state.hands.player.length === 0 ||
    state.pendingChoice !== null ||
    state.phase === 'HAND_COMPLETE' ||
    state.phase === 'TRICK_COMPLETE'
  ) {
    return run;
  }

  const drawCount = state.hands.player.length;
  const reservePool = shuffle([...state.deck.slice(1), ...state.hands.player], rng);
  const drawn = reservePool.slice(0, drawCount);
  const nextDeck =
    state.deck.length > 0
      ? [state.deck[0], ...reservePool.slice(drawCount)]
      : reservePool.slice(drawCount);

  const effectiveTrump = state.modifiers.noTrumps ? null : state.trumpSuit;
  const sortedHand = ruleSet.sortHand(drawn, effectiveTrump);

  return {
    ...run,
    lives: run.lives - 1,
    hand: {
      ...state,
      deck: nextDeck,
      hands: {
        ...state.hands,
        player: sortedHand,
      },
      voidsClearedAfterTrick: state.trickHistory.length,
      lastNotice: `Spent 1 life — redrew ${drawn.length} ${drawn.length === 1 ? 'card' : 'cards'}`,
    },
  };
}

export function toPublicGameView(
  state: HandState,
  ruleSet: RuleSet
): PublicGameView {
  return {
    computerHand: state.hands.computer,
    trumpCard: state.trumpCard,
    trumpSuit: state.modifiers.noTrumps ? null : state.trumpSuit,
    playerHandCount: state.hands.player.length,
    playerBid: state.playerBid,
    restriction: state.restriction,
    modifiers: state.modifiers,
    currentTrick: state.currentTrick,
    trickHistory: state.trickHistory,
    voidsClearedAfterTrick: state.voidsClearedAfterTrick,
    tricksWon: state.tricksWon,
    playerPoints: state.playerPoints,
    leader: state.leader,
    turn: state.turn,
    totalTricks: ruleSet.handSize,
    ruleSet,
  };
}
