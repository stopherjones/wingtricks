import type {
  Card,
  CardColor,
  CompletedTrick,
  PowerDef,
  RestrictionDef,
  Suit,
  Tier,
} from './types';
import { SUITS, SUIT_META, getCardColor } from './rules';
import levelsData from './levels.json';

interface LevelEntry {
  readonly id: string;
  readonly level: number;
}

function normalizeTier(value: number, fallback: Tier): Tier {
  const rounded = Math.round(value);
  if (rounded >= 1 && rounded <= 5) return rounded as Tier;
  return fallback;
}

function buildLevelMap(entries: readonly LevelEntry[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const entry of entries) {
    if (typeof entry.id === 'string' && typeof entry.level === 'number') {
      map.set(entry.id, entry.level);
    }
  }
  return map;
}

const POWER_LEVEL_OVERRIDES = buildLevelMap(levelsData.powers);
const RESTRICTION_LEVEL_OVERRIDES = buildLevelMap(levelsData.restrictions);

const COLORS: readonly CardColor[] = ['orange', 'brown'];

function capLabel(color: CardColor): string {
  return color === 'orange' ? 'Orange' : 'Brown';
}

function colorMatches(suit: Suit, color: CardColor): boolean {
  return getCardColor(suit) === color;
}

function playerWinningCard(trick: CompletedTrick): Card | null {
  if (trick.winner !== 'player') return null;
  return trick.plays.find((p) => p.by === 'player')?.card ?? null;
}

function playerWinningCards(tricks: readonly CompletedTrick[]): Card[] {
  const out: Card[] = [];
  for (const trick of tricks) {
    const card = playerWinningCard(trick);
    if (card) out.push(card);
  }
  return out;
}

function playerWonSlot(tricks: readonly CompletedTrick[], slot: number): boolean {
  const trick = tricks.find((t) => t.number === slot);
  return trick?.winner === 'player';
}

function playerWonSlots(tricks: readonly CompletedTrick[]): number[] {
  return tricks.filter((t) => t.winner === 'player').map((t) => t.number);
}


// ───────────────────────────────────────────────────────────────────────────
// Tiered Powers Catalog (70+ real, executable parametric powers)
// ───────────────────────────────────────────────────────────────────────────

function buildPowerCatalog(): PowerDef[] {
  const powers: PowerDef[] = [];

  // 1. Draw & Discard (4)
  const drawDefs: Array<{ count: number; tier: Tier; name: string }> = [
    { count: 1, tier: 1, name: 'Draw 1, Discard 1' },
    { count: 2, tier: 1, name: 'Draw 2, Discard 2' },
    { count: 3, tier: 2, name: 'Draw 3, Discard 3' },
    { count: 4, tier: 3, name: 'Draw 4, Discard 4' },
  ];
  for (const d of drawDefs) {
    powers.push({
      id: `draw-discard-${d.count}`,
      tier: d.tier,
      name: d.name,
      shortLabel: `Draw ${d.count}`,
      description: `Draw ${d.count} ${d.count === 1 ? 'card' : 'cards'}, then discard ${d.count} from your hand.`,
      category: 'deck',
      effect: { kind: 'drawDiscard', drawCount: d.count, discardCount: d.count },
    });
  }

  // 2. Redraw Suit (4)
  for (const suit of SUITS) {
    const label = SUIT_META[suit].label;
    powers.push({
      id: `redraw-suit-${suit}`,
      tier: 1,
      name: `Redraw ${label}`,
      shortLabel: `Drop ${SUIT_META[suit].shortLabel}`,
      description: `Discard all ${label} in your hand and draw that many replacements.`,
      category: 'deck',
      effect: { kind: 'redrawSuit', suit },
    });
  }

  // 3. Redraw Colour (2)
  for (const color of COLORS) {
    powers.push({
      id: `redraw-color-${color}`,
      tier: 2,
      name: `Redraw ${capLabel(color)}`,
      shortLabel: `Drop ${capLabel(color)}`,
      description: `Discard all ${capLabel(color)} cards in your hand and draw that many replacements.`,
      category: 'deck',
      effect: { kind: 'redrawColor', color },
    });
  }

  // 4. Redraw Low / High (4)
  powers.push(
    {
      id: 'redraw-low-1',
      tier: 1,
      name: 'Cycle Lowest',
      shortLabel: 'Cycle Low',
      description: 'Discard your lowest card and draw 1 replacement.',
      category: 'deck',
      effect: { kind: 'redrawLow', count: 1 },
    },
    {
      id: 'redraw-low-2',
      tier: 2,
      name: 'Cycle Lowest 2',
      shortLabel: 'Cycle 2 Low',
      description: 'Discard your 2 lowest cards and draw 2 replacements.',
      category: 'deck',
      effect: { kind: 'redrawLow', count: 2 },
    },
    {
      id: 'redraw-high-1',
      tier: 1,
      name: 'Cycle Highest',
      shortLabel: 'Cycle High',
      description: 'Discard your highest card and draw 1 replacement.',
      category: 'deck',
      effect: { kind: 'redrawHigh', count: 1 },
    },
    {
      id: 'redraw-high-2',
      tier: 2,
      name: 'Cycle Highest 2',
      shortLabel: 'Cycle 2 High',
      description: 'Discard your 2 highest cards and draw 2 replacements.',
      category: 'deck',
      effect: { kind: 'redrawHigh', count: 2 },
    }
  );

  // 5. Swaps (2)
  powers.push(
    {
      id: 'swap-lowest-deck',
      tier: 1,
      name: 'Swap Lowest',
      shortLabel: 'Swap Low',
      description: 'Swap your lowest card with the top card under the trump card.',
      category: 'deck',
      effect: { kind: 'swapLowestWithDeckTop' },
    },
    {
      id: 'swap-with-trump',
      tier: 2,
      name: 'Claim Trump Card',
      shortLabel: 'Take Trump',
      description: 'Swap one card from your hand with the face-up trump card.',
      category: 'trump',
      effect: { kind: 'swapWithTrumpCard' },
    }
  );

  // 6. Peek Intelligence (3)
  powers.push(
    {
      id: 'peek-1',
      tier: 1,
      name: 'Glimpse One',
      shortLabel: 'Peek 1',
      description: 'Reveal 1 hidden card in the computer hand for this hand.',
      category: 'deck',
      effect: { kind: 'peekComputer', count: 1 },
    },
    {
      id: 'peek-2',
      tier: 2,
      name: 'Glimpse Two',
      shortLabel: 'Peek 2',
      description: 'Reveal 2 hidden cards in the computer hand for this hand.',
      category: 'deck',
      effect: { kind: 'peekComputer', count: 2 },
    },
    {
      id: 'peek-all',
      tier: 3,
      name: 'Open Hand',
      shortLabel: 'Peek All',
      description: 'Reveal all remaining cards in the computer hand for this hand.',
      category: 'deck',
      effect: { kind: 'peekComputer', count: 5 },
    }
  );

  // 7. Trump Control (8)
  for (const suit of SUITS) {
    const label = SUIT_META[suit].label;
    powers.push({
      id: `set-trump-${suit}`,
      tier: 1,
      name: `Trumps: ${label}`,
      shortLabel: `Trump ${SUIT_META[suit].shortLabel}`,
      description: `Change the trump suit to ${label} for the rest of this hand.`,
      category: 'trump',
      effect: { kind: 'setTrumpSuit', suit },
    });
  }
  powers.push(
    {
      id: 'choose-trump',
      tier: 3,
      name: 'Wild Trump',
      shortLabel: 'Pick Trump',
      description: 'Choose any suit to become trump for the rest of this hand.',
      category: 'trump',
      effect: { kind: 'chooseTrumpSuit' },
    },
    {
      id: 'flip-new-trump',
      tier: 1,
      name: 'Cut for Trump',
      shortLabel: 'Cut Trump',
      description: 'Turn over a fresh card from the deck to set a new trump.',
      category: 'trump',
      effect: { kind: 'flipNewTrump' },
    },
    {
      id: 'rotate-trump',
      tier: 1,
      name: 'Rotate Trump',
      shortLabel: 'Shift Trump',
      description: 'Rotate trumps to the next suit (Nests → Eggs → Chicks → Feathers).',
      category: 'trump',
      effect: { kind: 'rotateTrump' },
    },
    {
      id: 'no-trumps',
      tier: 2,
      name: 'No Trumps',
      shortLabel: 'No Trump',
      description: 'Cancel trumps for the rest of this hand.',
      category: 'trump',
      effect: { kind: 'noTrumps' },
    }
  );

  // 8. Suit Multipliers (12 permutations: 4 suits × [×2, ×3, ×0])
  for (const suit of SUITS) {
    const label = SUIT_META[suit].label;
    const sym = SUIT_META[suit].shortLabel;
    powers.push(
      {
        id: `mult-suit-${suit}-2`,
        tier: 1,
        name: `${label} ×2`,
        shortLabel: `${sym} ×2`,
        description: `Tricks won with your ${label} cards count double this hand.`,
        category: 'multiplier',
        effect: { kind: 'suitMultiplier', suit, multiplier: 2 },
      },
      {
        id: `mult-suit-${suit}-3`,
        tier: 3,
        name: `${label} ×3`,
        shortLabel: `${sym} ×3`,
        description: `Tricks won with your ${label} cards count triple this hand.`,
        category: 'multiplier',
        effect: { kind: 'suitMultiplier', suit, multiplier: 3 },
      },
      {
        id: `mult-suit-${suit}-0`,
        tier: 2,
        name: `${label} ×0`,
        shortLabel: `${sym} ×0`,
        description: `Tricks won with your ${label} cards count for 0 points this hand.`,
        category: 'multiplier',
        effect: { kind: 'suitMultiplier', suit, multiplier: 0 },
      }
    );
  }

  // 9. Colour Multipliers (6 permutations: 2 colours × [×2, ×3, ×0])
  for (const color of COLORS) {
    const label = capLabel(color);
    powers.push(
      {
        id: `mult-color-${color}-2`,
        tier: 2,
        name: `${label} ×2`,
        shortLabel: `${label} ×2`,
        description: `Tricks won with your ${label} cards count double this hand.`,
        category: 'multiplier',
        effect: { kind: 'colorMultiplier', color, multiplier: 2 },
      },
      {
        id: `mult-color-${color}-3`,
        tier: 3,
        name: `${label} ×3`,
        shortLabel: `${label} ×3`,
        description: `Tricks won with your ${label} cards count triple this hand.`,
        category: 'multiplier',
        effect: { kind: 'colorMultiplier', color, multiplier: 3 },
      },
      {
        id: `mult-color-${color}-0`,
        tier: 2,
        name: `${label} ×0`,
        shortLabel: `${label} ×0`,
        description: `Tricks won with your ${label} cards count for 0 points this hand.`,
        category: 'multiplier',
        effect: { kind: 'colorMultiplier', color, multiplier: 0 },
      }
    );
  }

  // 10. Next-Trick / Special Multipliers (6)
  powers.push(
    {
      id: 'next-mult-2',
      tier: 1,
      name: 'Double Stakes',
      shortLabel: 'Next ×2',
      description: 'If you win the next trick, it counts for 2 points.',
      category: 'multiplier',
      effect: { kind: 'nextTrickMultiplier', multiplier: 2 },
    },
    {
      id: 'next-mult-3',
      tier: 2,
      name: 'Triple Stakes',
      shortLabel: 'Next ×3',
      description: 'If you win the next trick, it counts for 3 points.',
      category: 'multiplier',
      effect: { kind: 'nextTrickMultiplier', multiplier: 3 },
    },
    {
      id: 'next-mult-0',
      tier: 2,
      name: 'Null Trick',
      shortLabel: 'Next ×0',
      description: 'If you win the next trick, it counts for 0 points.',
      category: 'multiplier',
      effect: { kind: 'nextTrickMultiplier', multiplier: 0 },
    },
    {
      id: 'trump-mult-2',
      tier: 2,
      name: 'Double Trump',
      shortLabel: 'Trump ×2',
      description: 'Tricks won with a trump card count double this hand.',
      category: 'multiplier',
      effect: { kind: 'trumpMultiplier', multiplier: 2 },
    },
    {
      id: 'trump-mult-0',
      tier: 2,
      name: 'Hollow Trump',
      shortLabel: 'Trump ×0',
      description: 'Tricks won with a trump card count for 0 points this hand.',
      category: 'multiplier',
      effect: { kind: 'trumpMultiplier', multiplier: 0 },
    },
    {
      id: 'face-mult-2',
      tier: 2,
      name: 'Court Bonus',
      shortLabel: 'J–A ×2',
      description: 'Tricks won with a J, Q, K, or A count double this hand.',
      category: 'multiplier',
      effect: { kind: 'faceMultiplier', multiplier: 2 },
    }
  );

  // 11. Trick Control & Lead Manipulation (8)
  powers.push(
    {
      id: 'player-leads-next',
      tier: 1,
      name: 'Take the Lead',
      shortLabel: 'Lead Next',
      description: 'You lead the next trick.',
      category: 'control',
      effect: { kind: 'setNextLeader', leader: 'player' },
    },
    {
      id: 'computer-leads-next',
      tier: 1,
      name: 'Yield the Lead',
      shortLabel: 'Pass Lead',
      description: 'The computer must lead the next trick.',
      category: 'control',
      effect: { kind: 'setNextLeader', leader: 'computer' },
    },
    {
      id: 'force-win-next',
      tier: 3,
      name: 'Claim Next Trick',
      shortLabel: 'Win Next',
      description: 'You automatically win the next trick regardless of cards played.',
      category: 'control',
      effect: { kind: 'forceNextTrickWinner', winner: 'player' },
    },
    {
      id: 'force-lose-next',
      tier: 2,
      name: 'Throw Next Trick',
      shortLabel: 'Lose Next',
      description: 'You automatically lose the next trick regardless of cards played.',
      category: 'control',
      effect: { kind: 'forceNextTrickWinner', winner: 'computer' },
    },
    {
      id: 'lose-to-lead',
      tier: 1,
      name: 'Lose to Lead',
      shortLabel: 'Lose→Lead',
      description: 'If you lose the next trick, you lead the trick after.',
      category: 'control',
      effect: { kind: 'reverseLeadOnLossNextTrick' },
    },
    {
      id: 'reverse-ranks-next',
      tier: 2,
      name: 'Lowball Trick',
      shortLabel: '2 High',
      description: 'Reverse rank order (2 high, Ace low) for the next trick.',
      category: 'control',
      effect: { kind: 'reverseRanksNextTrick' },
    },
    {
      id: 'suit-break-next',
      tier: 2,
      name: 'Free Play',
      shortLabel: 'Any Suit',
      description: 'Ignore the follow-suit rule on the next trick.',
      category: 'control',
      effect: { kind: 'suitBreakNextTrick' },
    },
    {
      id: 'trump-lock-next',
      tier: 2,
      name: 'Trump Lock',
      shortLabel: 'No Trump 1T',
      description: 'Neither player may lead or cut with trump on the next trick if able.',
      category: 'control',
      effect: { kind: 'trumpLockNextTrick' },
    }
  );

  // 12. Hand Sculpting & Recovery (9)
  powers.push(
    {
      id: 'boost-lowest-2',
      tier: 1,
      name: 'Sharpen Lowest +2',
      shortLabel: 'Low +2',
      description: 'Raise your lowest card by 2 ranks (up to Ace).',
      category: 'hand',
      effect: { kind: 'boostLowest', delta: 2 },
    },
    {
      id: 'boost-lowest-4',
      tier: 2,
      name: 'Sharpen Lowest +4',
      shortLabel: 'Low +4',
      description: 'Raise your lowest card by 4 ranks (up to Ace).',
      category: 'hand',
      effect: { kind: 'boostLowest', delta: 4 },
    },
    {
      id: 'boost-chosen-2',
      tier: 1,
      name: 'Rank Up +2',
      shortLabel: 'Card +2',
      description: 'Choose a card in your hand and raise it by 2 ranks.',
      category: 'hand',
      effect: { kind: 'boostChosenCard', delta: 2 },
    },
    {
      id: 'boost-chosen-4',
      tier: 2,
      name: 'Rank Up +4',
      shortLabel: 'Card +4',
      description: 'Choose a card in your hand and raise it by 4 ranks.',
      category: 'hand',
      effect: { kind: 'boostChosenCard', delta: 4 },
    },
    {
      id: 'promote-to-ace',
      tier: 3,
      name: 'Crown an Ace',
      shortLabel: 'Make Ace',
      description: 'Choose a card in your hand and promote it to an Ace.',
      category: 'hand',
      effect: { kind: 'boostChosenCard', delta: 14, toAce: true },
    },
    {
      id: 'drop-highest-2',
      tier: 2,
      name: 'Humble Highest',
      shortLabel: 'High → 2',
      description: 'Lower your highest card all the way down to a 2.',
      category: 'hand',
      effect: { kind: 'dropHighestToTwo' },
    },
    {
      id: 'resuit-trump',
      tier: 3,
      name: 'Forge Trump',
      shortLabel: 'To Trump',
      description: 'Choose a card in your hand and convert it to the trump suit.',
      category: 'hand',
      effect: { kind: 'reSuitChosenToTrump' },
    },
    {
      id: 'resuit-common',
      tier: 2,
      name: 'Unify Suit',
      shortLabel: 'Match Suit',
      description: 'Choose a card and convert it to your most common suit.',
      category: 'hand',
      effect: { kind: 'reSuitChosenToMostCommon' },
    },
    {
      id: 'restore-life',
      tier: 3,
      name: 'Second Wind',
      shortLabel: '+1 Life',
      description: 'Restore 1 lost life (up to a maximum of 3 lives).',
      category: 'hand',
      effect: { kind: 'restoreLife', amount: 1 },
    }
  );

  // 13. Bonus Extra Suit/Rank Control Permutations to clear 70+ cleanly (4)
  powers.push(
    {
      id: 'trump-mult-3',
      tier: 3,
      name: 'Royal Trump',
      shortLabel: 'Trump ×3',
      description: 'Tricks won with a trump card count triple this hand.',
      category: 'multiplier',
      effect: { kind: 'trumpMultiplier', multiplier: 3 },
    },
    {
      id: 'boost-lowest-6',
      tier: 3,
      name: 'Surge Lowest +6',
      shortLabel: 'Low +6',
      description: 'Raise your lowest card by 6 ranks (up to Ace).',
      category: 'hand',
      effect: { kind: 'boostLowest', delta: 6 },
    }
  );

  return powers;
}

// ───────────────────────────────────────────────────────────────────────────
// Tiered Restrictions Catalog (60+ real, executable parametric restrictions)
// ───────────────────────────────────────────────────────────────────────────

function buildRestrictionCatalog(): RestrictionDef[] {
  const restrictions: RestrictionDef[] = [];

  // 1. Exact Trick Counts 0..5 (6)
  const exactTiers: Record<number, Tier> = {
    0: 2,
    1: 1,
    2: 1,
    3: 1,
    4: 2,
    5: 3,
  };
  for (let x = 0; x <= 5; x += 1) {
    restrictions.push({
      id: `exact-${x}`,
      tier: exactTiers[x],
      name: `Win ${x} ${x === 1 ? 'trick' : 'tricks'}`,
      description: `Win exactly ${x} ${x === 1 ? 'trick' : 'tricks'}.`,
      category: 'count',
      exactTricks: x,
      evaluate: (ctx) => ctx.playerTricks === x,
    });
  }

  // 2. Minimum / Maximum / Range / Parity (12)
  for (const min of [2, 3, 4]) {
    restrictions.push({
      id: `at-least-${min}`,
      tier: min === 4 ? 2 : 1,
      name: `Win ${min}+ tricks`,
      description: `Win at least ${min} tricks.`,
      category: 'count',
      minTricks: min,
      evaluate: (ctx) => ctx.playerTricks >= min,
    });
  }
  for (const max of [1, 2]) {
    restrictions.push({
      id: `at-most-${max}`,
      tier: 1,
      name: `Win at most ${max}`,
      description: `Win at most ${max} ${max === 1 ? 'trick' : 'tricks'}.`,
      category: 'count',
      maxTricks: max,
      evaluate: (ctx) => ctx.playerTricks <= max,
    });
  }
  restrictions.push(
    {
      id: 'parity-odd',
      tier: 1,
      name: 'Odd tricks',
      description: 'Win an odd number of tricks (1, 3, or 5).',
      category: 'count',
      evaluate: (ctx) => ctx.playerTricks % 2 === 1,
    },
    {
      id: 'parity-even',
      tier: 1,
      name: 'Even tricks',
      description: 'Win an even number of tricks (0, 2, or 4).',
      category: 'count',
      evaluate: (ctx) => ctx.playerTricks % 2 === 0,
    },
    {
      id: 'range-1-2',
      tier: 1,
      name: 'Win 1 or 2 tricks',
      description: 'Win between 1 and 2 tricks.',
      category: 'count',
      minTricks: 1,
      maxTricks: 2,
      evaluate: (ctx) => ctx.playerTricks >= 1 && ctx.playerTricks <= 2,
    },
    {
      id: 'range-2-3',
      tier: 1,
      name: 'Win 2 or 3 tricks',
      description: 'Win between 2 and 3 tricks.',
      category: 'count',
      minTricks: 2,
      maxTricks: 3,
      evaluate: (ctx) => ctx.playerTricks >= 2 && ctx.playerTricks <= 3,
    },
    {
      id: 'range-3-4',
      tier: 2,
      name: 'Win 3 or 4 tricks',
      description: 'Win between 3 and 4 tricks.',
      category: 'count',
      minTricks: 3,
      maxTricks: 4,
      evaluate: (ctx) => ctx.playerTricks >= 3 && ctx.playerTricks <= 4,
    },
    {
      id: 'beat-computer',
      tier: 1,
      name: 'Outscore computer',
      description: 'Win more tricks than the computer (3 or more).',
      category: 'count',
      minTricks: 3,
      evaluate: (ctx) => ctx.playerTricks > ctx.computerTricks,
    },
    {
      id: 'trail-computer',
      tier: 1,
      name: 'Stay behind',
      description: 'Win fewer tricks than the computer (2 or fewer).',
      category: 'count',
      maxTricks: 2,
      evaluate: (ctx) => ctx.playerTricks < ctx.computerTricks,
    }
  );

  // 3. Specific Trick Slots: Win Only Nth (5), Must Win Nth (5), Must Lose Nth (5)
  const ordinal = (n: number) =>
    n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;

  for (let n = 1; n <= 5; n += 1) {
    restrictions.push({
      id: `only-trick-${n}`,
      tier: n === 1 || n === 5 ? 2 : 3,
      name: `Only trick ${n}`,
      description: `Win only the ${ordinal(n)} trick and lose the other four.`,
      category: 'slot',
      exactTricks: 1,
      evaluate: (ctx) => {
        const slots = playerWonSlots(ctx.tricks);
        return slots.length === 1 && slots[0] === n;
      },
    });
  }

  for (let n = 1; n <= 5; n += 1) {
    restrictions.push({
      id: `win-trick-${n}`,
      tier: 1,
      name: `Win trick ${n}`,
      description: `Win the ${ordinal(n)} trick (other tricks are free).`,
      category: 'slot',
      minTricks: 1,
      evaluate: (ctx) => playerWonSlot(ctx.tricks, n),
    });
  }

  for (let n = 1; n <= 5; n += 1) {
    restrictions.push({
      id: `lose-trick-${n}`,
      tier: 1,
      name: `Lose trick ${n}`,
      description: `Do not win the ${ordinal(n)} trick.`,
      category: 'slot',
      maxTricks: 4,
      evaluate: (ctx) => !playerWonSlot(ctx.tricks, n),
    });
  }

  // 4. Slot Patterns & Streaks (7)
  restrictions.push(
    {
      id: 'first-and-last',
      tier: 2,
      name: 'First and last',
      description: 'Win both the 1st and 5th tricks.',
      category: 'slot',
      minTricks: 2,
      evaluate: (ctx) =>
        playerWonSlot(ctx.tricks, 1) && playerWonSlot(ctx.tricks, 5),
    },
    {
      id: 'only-odd-slots',
      tier: 3,
      name: 'Only odd tricks',
      description: 'Win tricks 1, 3, and 5 only (lose 2 and 4).',
      category: 'slot',
      exactTricks: 3,
      evaluate: (ctx) => {
        const slots = playerWonSlots(ctx.tricks);
        return (
          slots.length === 3 &&
          slots[0] === 1 &&
          slots[1] === 3 &&
          slots[2] === 5
        );
      },
    },
    {
      id: 'only-even-slots',
      tier: 3,
      name: 'Only even tricks',
      description: 'Win tricks 2 and 4 only (lose 1, 3, and 5).',
      category: 'slot',
      exactTricks: 2,
      evaluate: (ctx) => {
        const slots = playerWonSlots(ctx.tricks);
        return slots.length === 2 && slots[0] === 2 && slots[1] === 4;
      },
    },
    {
      id: 'first-two',
      tier: 2,
      name: 'Fast start',
      description: 'Win both the 1st and 2nd tricks.',
      category: 'slot',
      minTricks: 2,
      evaluate: (ctx) =>
        playerWonSlot(ctx.tricks, 1) && playerWonSlot(ctx.tricks, 2),
    },
    {
      id: 'last-two',
      tier: 2,
      name: 'Strong finish',
      description: 'Win both the 4th and 5th tricks.',
      category: 'slot',
      minTricks: 2,
      evaluate: (ctx) =>
        playerWonSlot(ctx.tricks, 4) && playerWonSlot(ctx.tricks, 5),
    },
    {
      id: 'two-in-a-row',
      tier: 1,
      name: 'Back to back',
      description: 'Win 2 consecutive tricks.',
      category: 'slot',
      minTricks: 2,
      evaluate: (ctx) => {
        for (let i = 1; i < ctx.tricks.length; i += 1) {
          if (
            ctx.tricks[i].winner === 'player' &&
            ctx.tricks[i - 1].winner === 'player'
          ) {
            return true;
          }
        }
        return false;
      },
    },
    {
      id: 'no-consecutive-wins',
      tier: 2,
      name: 'No streaks',
      description: 'Never win 2 tricks in a row.',
      category: 'slot',
      maxTricks: 3,
      evaluate: (ctx) => {
        for (let i = 1; i < ctx.tricks.length; i += 1) {
          if (
            ctx.tricks[i].winner === 'player' &&
            ctx.tricks[i - 1].winner === 'player'
          ) {
            return false;
          }
        }
        return true;
      },
    }
  );

  // 5. Suit Restrictions (12 permutations: 4 suits × [at least 1, only, zero])
  for (const suit of SUITS) {
    const label = SUIT_META[suit].label;
    restrictions.push(
      {
        id: `win-with-suit-${suit}`,
        tier: 1,
        name: `Win with ${label}`,
        description: `Win at least 1 trick with a ${label} card.`,
        category: 'card',
        minTricks: 1,
        evaluate: (ctx) =>
          playerWinningCards(ctx.tricks).some((c) => c.suit === suit),
      },
      {
        id: `only-suit-${suit}`,
        tier: 3,
        name: `Only ${label}`,
        description: `Win at least 1 trick, and only with ${label} cards.`,
        category: 'card',
        minTricks: 1,
        evaluate: (ctx) => {
          const cards = playerWinningCards(ctx.tricks);
          return cards.length >= 1 && cards.every((c) => c.suit === suit);
        },
      },
      {
        id: `no-suit-${suit}`,
        tier: 1,
        name: `No ${label} wins`,
        description: `Do not win any trick using a ${label} card.`,
        category: 'card',
        evaluate: (ctx) =>
          playerWinningCards(ctx.tricks).every((c) => c.suit !== suit),
      }
    );
  }

  // 6. Colour Restrictions (8 permutations: 2 colours × [at least 1, at least 2, only, zero])
  for (const color of COLORS) {
    const label = capLabel(color);
    restrictions.push(
      {
        id: `win-with-color-${color}`,
        tier: 1,
        name: `Win with ${label}`,
        description: `Win at least 1 trick with a ${label} card.`,
        category: 'card',
        minTricks: 1,
        evaluate: (ctx) =>
          playerWinningCards(ctx.tricks).some((c) => colorMatches(c.suit, color)),
      },
      {
        id: `win-two-color-${color}`,
        tier: 2,
        name: `Win 2+ ${label}`,
        description: `Win at least 2 tricks with ${label} cards.`,
        category: 'card',
        minTricks: 2,
        evaluate: (ctx) =>
          playerWinningCards(ctx.tricks).filter((c) =>
            colorMatches(c.suit, color)
          ).length >= 2,
      },
      {
        id: `only-color-${color}`,
        tier: 2,
        name: `Only ${label}`,
        description: `Win at least 1 trick, and only with ${label} cards.`,
        category: 'card',
        minTricks: 1,
        evaluate: (ctx) => {
          const cards = playerWinningCards(ctx.tricks);
          return (
            cards.length >= 1 &&
            cards.every((c) => colorMatches(c.suit, color))
          );
        },
      },
      {
        id: `no-color-${color}`,
        tier: 2,
        name: `No ${label} wins`,
        description: `Do not win any trick using a ${label} card.`,
        category: 'card',
        evaluate: (ctx) =>
          playerWinningCards(ctx.tricks).every(
            (c) => !colorMatches(c.suit, color)
          ),
      }
    );
  }

  // 7. Trump, Rank, Diversity & Lead Restrictions (14)
  restrictions.push(
    {
      id: 'win-with-trump',
      tier: 1,
      name: 'Win with trump',
      description: 'Win at least 1 trick with a trump card.',
      category: 'card',
      minTricks: 1,
      evaluate: (ctx) =>
        ctx.tricks.some((t) => {
          const c = playerWinningCard(t);
          return c !== null && t.trumpSuitUsed !== null && c.suit === t.trumpSuitUsed;
        }),
    },
    {
      id: 'no-trump-wins',
      tier: 2,
      name: 'No trump wins',
      description: 'Win zero tricks with trump cards.',
      category: 'card',
      evaluate: (ctx) =>
        ctx.tricks.every((t) => {
          const c = playerWinningCard(t);
          return c === null || t.trumpSuitUsed === null || c.suit !== t.trumpSuitUsed;
        }),
    },
    {
      id: 'final-trick-trump',
      tier: 3,
      name: 'Trump finale',
      description: 'Win the 5th trick using a trump card.',
      category: 'card',
      minTricks: 1,
      evaluate: (ctx) => {
        const last = ctx.tricks.find((t) => t.number === 5);
        if (!last || last.winner !== 'player' || last.trumpSuitUsed === null) {
          return false;
        }
        const c = playerWinningCard(last);
        return c !== null && c.suit === last.trumpSuitUsed;
      },
    },
    {
      id: 'win-with-face',
      tier: 1,
      name: 'Royal win',
      description: 'Win at least 1 trick with a J, Q, K, or A.',
      category: 'card',
      minTricks: 1,
      evaluate: (ctx) => playerWinningCards(ctx.tricks).some((c) => c.value >= 11),
    },
    {
      id: 'win-with-low',
      tier: 2,
      name: 'Low card win',
      description: 'Win at least 1 trick with a card ranked 7 or lower.',
      category: 'card',
      minTricks: 1,
      evaluate: (ctx) => playerWinningCards(ctx.tricks).some((c) => c.value <= 7),
    },
    {
      id: 'no-ak-wins',
      tier: 2,
      name: 'No Ace or King wins',
      description: 'Do not win any trick with an Ace or King.',
      category: 'card',
      evaluate: (ctx) => playerWinningCards(ctx.tricks).every((c) => c.value < 13),
    },
    {
      id: 'both-colors',
      tier: 2,
      name: 'Both colours',
      description: 'Win at least 1 trick with Orange and 1 with Brown.',
      category: 'card',
      minTricks: 2,
      evaluate: (ctx) => {
        const cards = playerWinningCards(ctx.tricks);
        return (
          cards.some((c) => colorMatches(c.suit, 'orange')) &&
          cards.some((c) => colorMatches(c.suit, 'brown'))
        );
      },
    },
    {
      id: 'two-suits',
      tier: 2,
      name: 'Two suits',
      description: 'Win tricks using at least 2 different suits.',
      category: 'card',
      minTricks: 2,
      evaluate: (ctx) =>
        new Set(playerWinningCards(ctx.tricks).map((c) => c.suit)).size >= 2,
    },
    {
      id: 'single-suit',
      tier: 3,
      name: 'Single suit',
      description: 'Win at least 1 trick, all with the same suit.',
      category: 'card',
      minTricks: 1,
      evaluate: (ctx) => {
        const cards = playerWinningCards(ctx.tricks);
        return cards.length >= 1 && new Set(cards.map((c) => c.suit)).size === 1;
      },
    },
    {
      id: 'win-while-leading',
      tier: 1,
      name: 'Win a lead',
      description: 'Win at least 1 trick that you led.',
      category: 'slot',
      minTricks: 1,
      evaluate: (ctx) =>
        ctx.tricks.some((t) => t.leader === 'player' && t.winner === 'player'),
    },
    {
      id: 'win-while-following',
      tier: 1,
      name: 'Win from behind',
      description: 'Win at least 1 trick that the computer led.',
      category: 'slot',
      minTricks: 1,
      evaluate: (ctx) =>
        ctx.tricks.some((t) => t.leader === 'computer' && t.winner === 'player'),
    },
    {
      id: 'score-at-least-2',
      tier: 1,
      name: 'Score 2+ points',
      description: 'Reach at least 2 points (multipliers count).',
      category: 'score',
      usesEffectiveScore: true,
      evaluate: (ctx) => ctx.playerPoints >= 2,
    },
    {
      id: 'score-at-least-3',
      tier: 2,
      name: 'Score 3+ points',
      description: 'Reach at least 3 points (multipliers count).',
      category: 'score',
      usesEffectiveScore: true,
      evaluate: (ctx) => ctx.playerPoints >= 3,
    },
    {
      id: 'score-at-least-4',
      tier: 3,
      name: 'Score 4+ points',
      description: 'Reach at least 4 points (multipliers count).',
      category: 'score',
      usesEffectiveScore: true,
      evaluate: (ctx) => ctx.playerPoints >= 4,
    },
    {
      id: 'score-exact-3',
      tier: 2,
      name: 'Score exactly 3',
      description: 'Finish with exactly 3 points (multipliers count).',
      category: 'score',
      usesEffectiveScore: true,
      evaluate: (ctx) => ctx.playerPoints === 3,
    },
    {
      id: 'score-exact-4',
      tier: 3,
      name: 'Score exactly 4',
      description: 'Finish with exactly 4 points (multipliers count).',
      category: 'score',
      usesEffectiveScore: true,
      evaluate: (ctx) => ctx.playerPoints === 4,
    }
  );

  return restrictions;
}

export const POWER_CATALOG: readonly PowerDef[] = buildPowerCatalog().map(
  (power) => {
    const override = POWER_LEVEL_OVERRIDES.get(power.id);
    return override === undefined
      ? power
      : { ...power, tier: normalizeTier(override, power.tier) };
  }
);

export const RESTRICTION_CATALOG: readonly RestrictionDef[] =
  buildRestrictionCatalog().map((restriction) => {
    const override = RESTRICTION_LEVEL_OVERRIDES.get(restriction.id);
    return override === undefined
      ? restriction
      : { ...restriction, tier: normalizeTier(override, restriction.tier) };
  });

export function getRestrictionTierForHand(handNumber: number): Tier | null {
  if (handNumber <= 1) return null;
  if (handNumber === 2) return 1;
  if (handNumber === 3) return 2;
  if (handNumber === 4) return 3;
  if (handNumber === 5) return 4;
  return 5;
}

export function getRewardTierForHand(handNumber: number): Tier {
  if (handNumber <= 2) return 1;
  if (handNumber === 3) return 2;
  if (handNumber === 4) return 3;
  if (handNumber === 5) return 4;
  return 5;
}

export function pickRandomPowerForTier(
  tier: Tier,
  rng: () => number = Math.random
): PowerDef {
  const pool = POWER_CATALOG.filter((p) => p.tier === tier);
  const chosenPool = pool.length > 0 ? pool : POWER_CATALOG;
  return chosenPool[Math.floor(rng() * chosenPool.length)];
}

export function pickRandomRestrictionForHand(
  tier: Tier,
  excludeId?: string,
  rng: () => number = Math.random
): RestrictionDef {
  const tierPool = RESTRICTION_CATALOG.filter(
    (r) => r.tier === tier && r.id !== excludeId
  );
  if (tierPool.length > 0) {
    return tierPool[Math.floor(rng() * tierPool.length)];
  }
  const fallback = RESTRICTION_CATALOG.filter((r) => r.id !== excludeId);
  return fallback[Math.floor(rng() * fallback.length)];
}
