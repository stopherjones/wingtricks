import { computeTrickPlayerPoints } from './engine';
import type {
  Card,
  CompletedTrick,
  PlayerId,
  PublicGameView,
  Suit,
} from './types';

const TARGET_SAMPLES = 220;
const MIN_SAMPLES = 48;
const TIME_BUDGET_MS = 100;

interface FastCard {
  card: Card;
  suit: number;
  value: number;
}

const SUIT_TO_INT: Record<Suit, number> = {
  clubs: 0,
  diamonds: 1,
  hearts: 2,
  spades: 3,
};

function toFast(card: Card): FastCard {
  return {
    card,
    suit: SUIT_TO_INT[card.suit],
    value: card.value,
  };
}

function challengerBeatsLead(
  challenger: FastCard,
  lead: FastCard,
  trumpInt: number,
  reverseRanks: boolean
): boolean {
  if (challenger.suit === lead.suit) {
    return reverseRanks
      ? challenger.value < lead.value
      : challenger.value > lead.value;
  }
  return trumpInt !== -1 && challenger.suit === trumpInt;
}

function deducePlayerVoidSuits(view: PublicGameView): Set<Suit> {
  const voids = new Set<Suit>();
  for (const trick of view.trickHistory) {
    if (
      trick.plays.length < 2 ||
      trick.playerHadSuitBreak ||
      trick.number <= view.voidsClearedAfterTrick
    ) {
      continue;
    }
    const first = trick.plays[0];
    const second = trick.plays[1];
    if (
      first.by === 'computer' &&
      second.by === 'player' &&
      second.card.suit !== first.card.suit
    ) {
      voids.add(first.card.suit);
    }
  }
  return voids;
}

function buildUnknownCardPool(view: PublicGameView): {
  validPool: Card[];
  fallbackPool: Card[];
} {
  const knownIds = new Set<string>();
  for (const card of view.computerHand) knownIds.add(card.id);
  knownIds.add(view.trumpCard.id);
  for (const play of view.currentTrick) knownIds.add(play.card.id);
  for (const trick of view.trickHistory) {
    for (const play of trick.plays) knownIds.add(play.card.id);
  }

  const allCards = view.ruleSet.createDeck();
  const fallbackPool = allCards.filter((card) => !knownIds.has(card.id));
  const playerVoids = deducePlayerVoidSuits(view);
  const validPool = fallbackPool.filter((card) => !playerVoids.has(card.suit));

  return { validPool, fallbackPool };
}

function sampleWithoutReplacement(
  pool: readonly Card[],
  count: number,
  out: FastCard[]
): void {
  const len = pool.length;
  const indices = new Int32Array(len);
  for (let i = 0; i < len; i += 1) indices[i] = i;

  for (let i = 0; i < count; i += 1) {
    const j = i + Math.floor(Math.random() * (len - i));
    const picked = indices[j];
    indices[j] = indices[i];
    out[i] = toFast(pool[picked]);
  }
}

/**
 * Evaluates whether a sampled world lets the player achieve either the active
 * Restriction or the manual exact bid (Hand 1), respecting active multipliers
 * and one-trick rule modifiers.
 */
function createWorldSolver(
  compHand: FastCard[],
  playerHand: FastCard[],
  view: PublicGameView,
  trumpInt: number,
  startTrickNumber: number
) {
  const compLen = compHand.length;
  const playerLen = playerHand.length;
  const restriction = view.restriction;
  const targetBid = view.playerBid ?? 0;
  const effectiveTrump = view.trumpSuit;

  // Persistent modifiers apply to every remaining trick in the search
  const persistentMods = {
    suitMultipliers: view.modifiers.suitMultipliers,
    colorMultipliers: view.modifiers.colorMultipliers,
    trumpMultiplier: view.modifiers.trumpMultiplier,
    faceMultiplier: view.modifiers.faceMultiplier,
    nextTrickMultiplier: null,
    noTrumps: view.modifiers.noTrumps,
    reverseRanksNextTrick: false,
    reverseLeadOnLossNextTrick: false,
    forcedNextTrickWinner: null,
    suitBreakNextTrick: false,
    trumpLockNextTrick: false,
    nextLeaderOverride: null,
    revealedComputerCardIds: [],
  };

  // Pre-seed trick history buffer for restriction evaluation
  const simTricks: CompletedTrick[] = [...view.trickHistory];
  const hasSimpleCountOnly =
    restriction === null || restriction.category === 'count';

  // Fast memoization when objective only depends on (hands, turn, playerTricks/points)
  const canMemo = hasSimpleCountOnly && startTrickNumber >= 2;
  const memo = canMemo ? new Int8Array(1 << 14) : null;

  function canPruneEarly(
    playerTricks: number,
    playerPoints: number,
    remainingTricks: number
  ): boolean {
    if (restriction === null) {
      if (playerPoints > targetBid + 1) return true;
      // Only safely prune low side if no multipliers > 1 are active
      const hasUpMult =
        Object.values(persistentMods.suitMultipliers).some((v) => (v ?? 1) > 1) ||
        Object.values(persistentMods.colorMultipliers).some((v) => (v ?? 1) > 1) ||
        (persistentMods.trumpMultiplier ?? 1) > 1 ||
        (persistentMods.faceMultiplier ?? 1) > 1;
      if (!hasUpMult && playerPoints + remainingTricks < targetBid - 1) {
        return true;
      }
      return false;
    }

    if (
      restriction.exactTricks !== undefined &&
      (playerTricks > restriction.exactTricks ||
        playerTricks + remainingTricks < restriction.exactTricks)
    ) {
      return true;
    }
    if (
      restriction.minTricks !== undefined &&
      playerTricks + remainingTricks < restriction.minTricks
    ) {
      return true;
    }
    if (
      restriction.maxTricks !== undefined &&
      playerTricks > restriction.maxTricks
    ) {
      return true;
    }
    return false;
  }

  function evaluateTerminal(
    playerTricks: number,
    computerTricks: number,
    playerPoints: number
  ): boolean {
    if (restriction === null) {
      return Math.abs(playerPoints - targetBid) <= 1;
    }
    return restriction.evaluate({
      tricks: simTricks,
      playerTricks,
      computerTricks,
      playerPoints,
    });
  }

  function resolveOneTrick(
    trickNumber: number,
    leader: PlayerId,
    compCard: FastCard,
    playerCard: FastCard
  ): { winner: PlayerId; points: number; nextLeader: PlayerId } {
    const isCurrentRootTrick = trickNumber === view.trickHistory.length + 1;
    const reverseRanks =
      isCurrentRootTrick && view.modifiers.reverseRanksNextTrick;
    const forcedWinner = isCurrentRootTrick
      ? view.modifiers.forcedNextTrickWinner
      : null;
    const reverseLeadOnLoss =
      isCurrentRootTrick && view.modifiers.reverseLeadOnLossNextTrick;
    const mods = isCurrentRootTrick ? view.modifiers : persistentMods;

    let winner: PlayerId;
    if (forcedWinner) {
      winner = forcedWinner;
    } else if (leader === 'computer') {
      const playerWon = challengerBeatsLead(
        playerCard,
        compCard,
        trumpInt,
        reverseRanks
      );
      winner = playerWon ? 'player' : 'computer';
    } else {
      const compWon = challengerBeatsLead(
        compCard,
        playerCard,
        trumpInt,
        reverseRanks
      );
      winner = compWon ? 'computer' : 'player';
    }

    const points = computeTrickPlayerPoints(
      winner,
      playerCard.card,
      effectiveTrump,
      mods
    );

    const nextLeader =
      reverseLeadOnLoss && winner === 'computer' ? 'player' : winner;

    return { winner, points, nextLeader };
  }

  function pushSimTrick(
    trickNumber: number,
    leader: PlayerId,
    compCard: FastCard,
    playerCard: FastCard,
    winner: PlayerId,
    playerPoints: number
  ): void {
    simTricks.push({
      number: trickNumber,
      leader,
      plays:
        leader === 'computer'
          ? [
              { by: 'computer', card: compCard.card },
              { by: 'player', card: playerCard.card },
            ]
          : [
              { by: 'player', card: playerCard.card },
              { by: 'computer', card: compCard.card },
            ],
      winner,
      playerPoints,
      trumpSuitUsed: effectiveTrump,
      reversedRanks: false,
      forcedWinner: null,
      reverseLeadOnLoss: false,
      playerHadSuitBreak: false,
    });
  }

  function playerCanWin(
    compUsed: number,
    playerUsed: number,
    compTurn: boolean,
    leadIdx: number,
    playerTricks: number,
    computerTricks: number,
    playerPoints: number,
    remainingTricks: number
  ): boolean {
    const trickNumber = view.totalTricks - remainingTricks + 1;
    const isRootTrick = trickNumber === view.trickHistory.length + 1;
    const suitBreak = isRootTrick && view.modifiers.suitBreakNextTrick;
    const trumpLocked = isRootTrick && view.modifiers.trumpLockNextTrick;

    let memoKey = -1;
    if (leadIdx === -1) {
      if (canPruneEarly(playerTricks, playerPoints, remainingTricks)) {
        return false;
      }
      if (remainingTricks === 0) {
        return evaluateTerminal(playerTricks, computerTricks, playerPoints);
      }

      if (memo && restriction && restriction.category === 'count' && !restriction.usesEffectiveScore) {
        memoKey =
          compUsed |
          (playerUsed << 5) |
          ((compTurn ? 1 : 0) << 10) |
          (playerTricks << 11);
        const cached = memo[memoKey];
        if (cached !== 0) return cached === 2;
      }
    }

    let result: boolean;

    if (leadIdx === -1) {
      if (compTurn) {
        let hasNonTrump = false;
        if (trumpLocked && trumpInt !== -1) {
          for (let c = 0; c < compLen; c += 1) {
            if ((compUsed & (1 << c)) === 0 && compHand[c].suit !== trumpInt) {
              hasNonTrump = true;
              break;
            }
          }
        }
        result = true;
        for (let c = 0; c < compLen; c += 1) {
          const bit = 1 << c;
          if (compUsed & bit) continue;
          if (hasNonTrump && compHand[c].suit === trumpInt) continue;
          if (
            !playerCanWin(
              compUsed | bit,
              playerUsed,
              false,
              c,
              playerTricks,
              computerTricks,
              playerPoints,
              remainingTricks
            )
          ) {
            result = false;
            break;
          }
        }
      } else {
        let hasNonTrump = false;
        if (trumpLocked && trumpInt !== -1) {
          for (let p = 0; p < playerLen; p += 1) {
            if ((playerUsed & (1 << p)) === 0 && playerHand[p].suit !== trumpInt) {
              hasNonTrump = true;
              break;
            }
          }
        }
        result = false;
        for (let p = 0; p < playerLen; p += 1) {
          const bit = 1 << p;
          if (playerUsed & bit) continue;
          if (hasNonTrump && playerHand[p].suit === trumpInt) continue;
          if (
            playerCanWin(
              compUsed,
              playerUsed | bit,
              true,
              p,
              playerTricks,
              computerTricks,
              playerPoints,
              remainingTricks
            )
          ) {
            result = true;
            break;
          }
        }
      }

      if (memo && memoKey !== -1) {
        memo[memoKey] = result ? 2 : 1;
      }
      return result;
    }

    if (!compTurn) {
      // Player follows computer's lead
      const leadCard = compHand[leadIdx];
      let hasLeadSuit = false;
      if (!suitBreak) {
        for (let p = 0; p < playerLen; p += 1) {
          if ((playerUsed & (1 << p)) === 0 && playerHand[p].suit === leadCard.suit) {
            hasLeadSuit = true;
            break;
          }
        }
      }

      let hasNonTrump = false;
      if (trumpLocked && trumpInt !== -1 && !hasLeadSuit) {
        for (let p = 0; p < playerLen; p += 1) {
          if ((playerUsed & (1 << p)) === 0 && playerHand[p].suit !== trumpInt) {
            hasNonTrump = true;
            break;
          }
        }
      }

      result = false;
      for (let p = 0; p < playerLen; p += 1) {
        const bit = 1 << p;
        if (playerUsed & bit) continue;
        const pCard = playerHand[p];
        if (hasLeadSuit && pCard.suit !== leadCard.suit) continue;
        if (hasNonTrump && pCard.suit === trumpInt) continue;

        const { winner, points, nextLeader } = resolveOneTrick(
          trickNumber,
          'computer',
          leadCard,
          pCard
        );

        pushSimTrick(trickNumber, 'computer', leadCard, pCard, winner, points);
        const canWin = playerCanWin(
          compUsed,
          playerUsed | bit,
          nextLeader === 'computer',
          -1,
          playerTricks + (winner === 'player' ? 1 : 0),
          computerTricks + (winner === 'computer' ? 1 : 0),
          playerPoints + points,
          remainingTricks - 1
        );
        simTricks.pop();

        if (canWin) {
          result = true;
          break;
        }
      }
      return result;
    }

    // Computer follows player's lead
    const leadCard = playerHand[leadIdx];
    let hasLeadSuit = false;
    for (let c = 0; c < compLen; c += 1) {
      if ((compUsed & (1 << c)) === 0 && compHand[c].suit === leadCard.suit) {
        hasLeadSuit = true;
        break;
      }
    }

    let hasNonTrump = false;
    if (trumpLocked && trumpInt !== -1 && !hasLeadSuit) {
      for (let c = 0; c < compLen; c += 1) {
        if ((compUsed & (1 << c)) === 0 && compHand[c].suit !== trumpInt) {
          hasNonTrump = true;
          break;
        }
      }
    }

    result = true;
    for (let c = 0; c < compLen; c += 1) {
      const bit = 1 << c;
      if (compUsed & bit) continue;
      const cCard = compHand[c];
      if (hasLeadSuit && cCard.suit !== leadCard.suit) continue;
      if (hasNonTrump && cCard.suit === trumpInt) continue;

      const { winner, points, nextLeader } = resolveOneTrick(
        trickNumber,
        'player',
        cCard,
        leadCard
      );

      pushSimTrick(trickNumber, 'player', cCard, leadCard, winner, points);
      const canWin = playerCanWin(
        compUsed | bit,
        playerUsed,
        nextLeader === 'computer',
        -1,
        playerTricks + (winner === 'player' ? 1 : 0),
        computerTricks + (winner === 'computer' ? 1 : 0),
        playerPoints + points,
        remainingTricks - 1
      );
      simTricks.pop();

      if (!canWin) {
        result = false;
        break;
      }
    }
    return result;
  }

  return { playerCanWin, resolveOneTrick, pushSimTrick, simTricks };
}

function chooseTieBreak(candidates: Card[], view: PublicGameView): Card {
  const trumpSuit = view.trumpSuit;
  return [...candidates].sort((a, b) => {
    const aTrump = trumpSuit !== null && a.suit === trumpSuit ? 1 : 0;
    const bTrump = trumpSuit !== null && b.suit === trumpSuit ? 1 : 0;
    if (aTrump !== bTrump) return aTrump - bTrump;
    return a.value - b.value;
  })[0];
}

/**
 * Selects the computer's best legal card using fair determinized minimax
 * tailored to the active Restriction, manual bid, and trick modifiers.
 */
export function chooseComputerCard(view: PublicGameView): Card {
  const legalMoves = view.ruleSet.getLegalMoves(
    view.computerHand,
    view.currentTrick,
    view.trumpSuit,
    { trumpLocked: view.modifiers.trumpLockNextTrick }
  );

  if (legalMoves.length === 1) {
    return legalMoves[0];
  }

  const { validPool, fallbackPool } = buildUnknownCardPool(view);
  const pool =
    validPool.length >= view.playerHandCount ? validPool : fallbackPool;

  const trumpInt = view.trumpSuit !== null ? SUIT_TO_INT[view.trumpSuit] : -1;
  const compFastHand = view.computerHand.map(toFast);
  const legalIndices = legalMoves.map((move) =>
    view.computerHand.findIndex((card) => card.id === move.id)
  );
  const playerLeadFast =
    view.currentTrick.length === 1 ? toFast(view.currentTrick[0].card) : null;
  const remainingTricks = view.totalTricks - view.trickHistory.length;
  const trickNumber = view.trickHistory.length + 1;

  const compStopCounts = new Int32Array(legalMoves.length);
  const playerFastHand: FastCard[] = new Array(view.playerHandCount);

  const exactSingleCard = view.playerHandCount === 1;
  const startTime = performance.now();
  let samplesRun = 0;

  const evaluateWorld = () => {
    const { playerCanWin, resolveOneTrick, pushSimTrick, simTricks } =
      createWorldSolver(compFastHand, playerFastHand, view, trumpInt, trickNumber);

    for (let m = 0; m < legalMoves.length; m += 1) {
      const compIdx = legalIndices[m];
      const compBit = 1 << compIdx;
      let playerCanAchieve: boolean;

      if (playerLeadFast) {
        const { winner, points, nextLeader } = resolveOneTrick(
          trickNumber,
          'player',
          compFastHand[compIdx],
          playerLeadFast
        );
        pushSimTrick(
          trickNumber,
          'player',
          compFastHand[compIdx],
          playerLeadFast,
          winner,
          points
        );
        playerCanAchieve = playerCanWin(
          compBit,
          0,
          nextLeader === 'computer',
          -1,
          view.tricksWon.player + (winner === 'player' ? 1 : 0),
          view.tricksWon.computer + (winner === 'computer' ? 1 : 0),
          view.playerPoints + points,
          remainingTricks - 1
        );
        simTricks.pop();
      } else {
        playerCanAchieve = playerCanWin(
          compBit,
          0,
          false,
          compIdx,
          view.tricksWon.player,
          view.tricksWon.computer,
          view.playerPoints,
          remainingTricks
        );
      }

      if (!playerCanAchieve) {
        compStopCounts[m] += 1;
      }
    }
  };

  if (exactSingleCard) {
    for (let idx = 0; idx < pool.length; idx += 1) {
      playerFastHand[0] = toFast(pool[idx]);
      evaluateWorld();
      samplesRun += 1;
    }
  } else {
    while (samplesRun < TARGET_SAMPLES) {
      if (
        samplesRun >= MIN_SAMPLES &&
        performance.now() - startTime >= TIME_BUDGET_MS
      ) {
        break;
      }
      sampleWithoutReplacement(pool, view.playerHandCount, playerFastHand);
      evaluateWorld();
      samplesRun += 1;
    }
  }

  let bestScore = -1;
  for (let m = 0; m < legalMoves.length; m += 1) {
    if (compStopCounts[m] > bestScore) {
      bestScore = compStopCounts[m];
    }
  }

  const bestMoves = legalMoves.filter((_, m) => compStopCounts[m] === bestScore);
  return bestMoves.length === 1 ? bestMoves[0] : chooseTieBreak(bestMoves, view);
}
