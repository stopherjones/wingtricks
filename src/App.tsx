import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Info, Shield } from 'lucide-react';
import { SiteFooter } from './components/SiteFooter';
import { loadSavedRun, saveRun } from './game/runPersistence';
import { BirdDetailModal } from './components/BirdDetailModal';
import { BirdPhoto } from './components/BirdPhoto';
import {
  EncounterBirdSummary,
  RewardBirdSummary,
} from './components/BirdSummaryCard';
import { LifeListModal } from './components/LifeListModal';
import { PlayingCard, SuitIcon } from './components/PlayingCard';
import { chooseComputerCard } from './game/ai';
import {
  BUNDLED_BIRD_DATASET,
  loadLiveBirdDataset,
  type BirdCard,
  type BirdDataset,
} from './game/birds';
import {
  activatePowerChip,
  advanceAfterTrick,
  cancelPendingPowerChoice,
  createInitialRun,
  getLegalMovesForPlayer,
  getUpcomingLeader,
  hasActiveMultipliers,
  playCard,
  proceedAfterHand,
  resolvePendingDiscard,
  resolvePendingHandCard,
  resolvePendingTrumpSuit,
  sacrificeLifeRedrawHand,
  sacrificeLifeRedrawRestriction,
  startActiveTrick,
  submitBid,
  toPublicGameView,
} from './game/engine';
import {
  countWonBirds,
  recordHandsWonInRun,
  loadLifeList,
  recordBirdEarned,
  saveLifeList,
  type LifeListState,
} from './game/lifeList';
import { STANDARD_FIVE_CARD_RULES, SUITS, SUIT_META } from './game/rules';
import type { ActiveModifiers, RunState, Suit } from './game/types';
import { HomeScreen } from './components/HomeScreen';

const RULES = STANDARD_FIVE_CARD_RULES;
const COMPUTER_MOVE_DELAY_MS = 520;
const TRICK_RESOLVE_DELAY_MS = 1150;

function formatActiveModifiers(mods: ActiveModifiers): string[] {
  const parts: string[] = [];
  if (mods.noTrumps) parts.push('No Trumps');
  for (const suit of SUITS) {
    const val = mods.suitMultipliers[suit];
    if (val !== undefined) parts.push(`${SUIT_META[suit].shortLabel} ×${val}`);
  }
  if (mods.colorMultipliers.orange !== undefined) {
    parts.push(`Orange ×${mods.colorMultipliers.orange}`);
  }
  if (mods.colorMultipliers.brown !== undefined) {
    parts.push(`Brown ×${mods.colorMultipliers.brown}`);
  }
  if (mods.trumpMultiplier !== null) {
    parts.push(`Trump ×${mods.trumpMultiplier}`);
  }
  if (mods.faceMultiplier !== null) {
    parts.push(`J–A ×${mods.faceMultiplier}`);
  }
  if (mods.nextTrickMultiplier !== null) {
    parts.push(`Next ×${mods.nextTrickMultiplier}`);
  }
  if (mods.reverseRanksNextTrick) parts.push('2 High');
  if (mods.reverseLeadOnLossNextTrick) parts.push('Lose→Lead');
  if (mods.forcedNextTrickWinner === 'player') parts.push('Win Next');
  if (mods.forcedNextTrickWinner === 'computer') parts.push('Lose Next');
  if (mods.suitBreakNextTrick) parts.push('Any Suit');
  if (mods.trumpLockNextTrick) parts.push('Trump Lock');
  if (mods.nextLeaderOverride === 'player') parts.push('You Lead');
  if (mods.nextLeaderOverride === 'computer') parts.push('AI Leads');
  return parts;
}

// Remembers which deal's intro has already been shown, so a refresh mid-hand
// doesn't reopen it. A new deal has a different fingerprint and shows the intro.
const INTRO_KEY = 'five-feathers:intro:v1';

// Identifies a new hand, not a retry. Losing keeps the same hand number and bird
// (only the cards are redealt), so a retry gives the same fingerprint and no intro.
function dealFingerprint(run: RunState): string {
  return [
    run.handNumber,
    run.hand.encounterBird?.code ?? 'none',
    run.hand.restriction?.id ?? 'none',
  ].join('|');
}

export default function App() {
  const [birdDataset, setBirdDataset] = useState<BirdDataset>(
    BUNDLED_BIRD_DATASET
  );
  const [lifeList, setLifeList] = useState<LifeListState>(() => loadLifeList());
  const [inspectedBird, setInspectedBird] = useState<BirdCard | null>(null);
  const [lifeListOpen, setLifeListOpen] = useState(false);
  const [introOpen, setIntroOpen] = useState(false);

  const [run, setRun] = useState<RunState>(
    () =>
      loadSavedRun(BUNDLED_BIRD_DATASET) ??
      createInitialRun(RULES, Math.random, BUNDLED_BIRD_DATASET)
  );
  const [screen, setScreen] = useState<'home' | 'game'>('home');
  const [previewChipId, setPreviewChipId] = useState<string | null>(null);
  const [previewLifeline, setPreviewLifeline] = useState<
    'hand' | 'restriction' | null
  >(null);
  const [discardSelection, setDiscardSelection] = useState<string[]>([]);
  const timerRef = useRef<number | null>(null);
  // Seed with the chip already logged before a refresh so it isn't counted twice.
  const loggedChipIdsRef = useRef<Set<string>>(
    new Set(run.lastEarnedChip ? [run.lastEarnedChip.instanceId] : [])
  );

  const state = run.hand;

  // Persist the run on every change so a refresh resumes the same hand.
  useEffect(() => {
    saveRun(run);
  }, [run]);

  // Refresh from published birds.json / latest.json if newer than bundled snapshot.
  useEffect(() => {
    let active = true;
    loadLiveBirdDataset().then((live) => {
      if (!active || !live) return;
      const isNewer =
        live.updatedAt !== BUNDLED_BIRD_DATASET.updatedAt ||
        live.latestUpdatedAt !== BUNDLED_BIRD_DATASET.latestUpdatedAt;
      if (isNewer) {
        setBirdDataset(live);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Permanently log each newly earned bird card to the saved browser Life List.
  useEffect(() => {
    const earned = run.lastEarnedChip;
    if (!earned?.bird) return;
    if (loggedChipIdsRef.current.has(earned.instanceId)) return;
    loggedChipIdsRef.current.add(earned.instanceId);
    const birdCode = earned.bird.code;
    setLifeList((prev) => {
      const next = recordBirdEarned(prev, birdCode);
      saveLifeList(next);
      return next;
    });
  }, [run.lastEarnedChip]);

  const eligibleCodesSet = useMemo(
    () => new Set(birdDataset.all.map((b) => b.code)),
    [birdDataset.all]
  );

  const wonCount = useMemo(
    () => countWonBirds(lifeList, eligibleCodesSet),
    [lifeList, eligibleCodesSet]
  );

  const clearPendingTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearPendingTimer();
  }, [clearPendingTimer]);

  useEffect(() => {
    if (state.pendingChoice?.type !== 'discard') {
      setDiscardSelection([]);
    }
    if (
      state.phase !== 'PRE_TRICK_PAUSE' &&
      state.phase !== 'BETWEEN_TRICKS' &&
      state.phase !== 'BIDDING'
    ) {
      setPreviewChipId(null);
    }
    if (
      state.phase === 'HAND_COMPLETE' ||
      state.phase === 'TRICK_COMPLETE' ||
      state.pendingChoice !== null ||
      run.lives <= 1
    ) {
      setPreviewLifeline(null);
    }
  }, [state.phase, state.pendingChoice?.type, run.lives]);

  const handleRestartRun = useCallback(() => {
    clearPendingTimer();
    setPreviewChipId(null);
    setPreviewLifeline(null);
    setDiscardSelection([]);
    setInspectedBird(null);
    setRun(createInitialRun(RULES, Math.random, birdDataset));
    // A fresh run's first hand should always introduce itself.
    try {
      window.localStorage.removeItem(INTRO_KEY);
    } catch {
      // Storage unavailable: nothing to clear.
    }
    setScreen('game');
  }, [clearPendingTimer, birdDataset]);

  const hasProgress =
    !run.runOver &&
    (run.handsCleared > 0 || run.lives < run.maxLives || run.handNumber > 1);

  const handlePlay = useCallback(() => {
    if (run.runOver) {
      handleRestartRun();
      return;
    }
    setScreen('game');
  }, [run.runOver, handleRestartRun]);


  const handleProceedAfterHand = useCallback(() => {
    clearPendingTimer();
    setPreviewChipId(null);
    setPreviewLifeline(null);
    setDiscardSelection([]);
    setRun((prev) => proceedAfterHand(prev, RULES, Math.random, birdDataset));
  }, [clearPendingTimer, birdDataset]);

  const handleBid = useCallback(
    (bid: number) => {
      clearPendingTimer();
      setPreviewChipId(null);
      setRun((prev) => ({
        ...prev,
        hand: submitBid(prev.hand, bid, RULES, prev.chips.length > 0),
      }));
    },
    [clearPendingTimer]
  );

  const handleStartNextTrick = useCallback(() => {
    clearPendingTimer();
    setPreviewChipId(null);
    setRun((prev) => ({
      ...prev,
      hand: startActiveTrick(prev.hand, RULES),
    }));
  }, [clearPendingTimer]);

  const handleUseChip = useCallback(
    (chipInstanceId: string) => {
      clearPendingTimer();
      setPreviewChipId(null);
      setPreviewLifeline(null);
      setDiscardSelection([]);
      setRun((prev) => activatePowerChip(prev, chipInstanceId, RULES));
    },
    [clearPendingTimer]
  );

  const handleConfirmLifeline = useCallback(() => {
    if (!previewLifeline) return;
    clearPendingTimer();
    const chosen = previewLifeline;
    setPreviewLifeline(null);
    setPreviewChipId(null);
    setRun((prev) =>
      chosen === 'hand'
        ? sacrificeLifeRedrawHand(prev, RULES)
        : sacrificeLifeRedrawRestriction(prev, Math.random, birdDataset)
    );
  }, [previewLifeline, clearPendingTimer, birdDataset]);

  const handleCancelChoice = useCallback(() => {
    setRun((prev) => cancelPendingPowerChoice(prev));
  }, []);

  const handleSelectTrumpSuit = useCallback((suit: Suit) => {
    setRun((prev) => resolvePendingTrumpSuit(prev, suit, RULES));
  }, []);

  const handleConfirmDiscard = useCallback(() => {
    setRun((prev) => resolvePendingDiscard(prev, discardSelection, RULES));
    setDiscardSelection([]);
  }, [discardSelection]);

  const isPausePhase =
    state.phase === 'PRE_TRICK_PAUSE' || state.phase === 'BETWEEN_TRICKS';
  const upcomingLeader = isPausePhase ? getUpcomingLeader(state, RULES) : null;
  const canLeadFromPause =
    isPausePhase && state.pendingChoice === null && upcomingLeader === 'player';

  const legalPlayerCardIds = useMemo(() => {
    if (state.phase === 'PLAYER_TURN') {
      return new Set(
        getLegalMovesForPlayer(state, 'player', RULES).map((card) => card.id)
      );
    }
    if (canLeadFromPause) {
      const effectiveTrump = state.modifiers.noTrumps ? null : state.trumpSuit;
      return new Set(
        RULES.getLegalMoves(state.hands.player, [], effectiveTrump, {
          trumpLocked: state.modifiers.trumpLockNextTrick,
        }).map((card) => card.id)
      );
    }
    return new Set<string>();
  }, [
    state.phase,
    canLeadFromPause,
    state.hands.player,
    state.currentTrick,
    state.trumpSuit,
    state.modifiers.noTrumps,
    state.modifiers.suitBreakNextTrick,
    state.modifiers.trumpLockNextTrick,
  ]);

  const handleCardClick = useCallback(
    (cardId: string) => {
      if (state.pendingChoice?.type === 'discard') {
        const needed = state.pendingChoice.count;
        setDiscardSelection((prev) => {
          if (prev.includes(cardId)) return prev.filter((id) => id !== cardId);
          if (prev.length >= needed) return prev;
          return [...prev, cardId];
        });
        return;
      }

      if (state.pendingChoice?.type === 'chooseHandCard') {
        setRun((prev) => resolvePendingHandCard(prev, cardId, RULES));
        return;
      }

      if (canLeadFromPause) {
        if (!legalPlayerCardIds.has(cardId)) return;
        clearPendingTimer();
        setPreviewChipId(null);
        setPreviewLifeline(null);
        setRun((prev) => {
          const started = startActiveTrick(prev.hand, RULES);
          if (started.phase !== 'PLAYER_TURN') return prev;
          return { ...prev, hand: playCard(started, 'player', cardId, RULES) };
        });
        return;
      }

      if (state.phase === 'PLAYER_TURN') {
        clearPendingTimer();
        setRun((prev) => ({
          ...prev,
          hand: playCard(prev.hand, 'player', cardId, RULES),
        }));
      }
    },
    [
      state.pendingChoice,
      state.phase,
      canLeadFromPause,
      legalPlayerCardIds,
      clearPendingTimer,
    ]
  );

  // Keep the best-run record up to date as hands are won.
  useEffect(() => {
    setLifeList((prev) => recordHandsWonInRun(prev, run.handsCleared));
  }, [run.handsCleared]);

  // Open the "New Hand" detail once per deal, and record it so a refresh
  // during the same hand doesn't show it again.
  const dealKey = useMemo(() => dealFingerprint(run), [run.handNumber, state.encounterBird, state.restriction]);
  useEffect(() => {
    if (screen !== 'game' || run.runOver || !state.restriction || !state.encounterBird) return;
    let lastShown: string | null = null;
    try {
      lastShown = window.localStorage.getItem(INTRO_KEY);
    } catch {
      lastShown = null;
    }
    if (lastShown === dealKey) return;
    try {
      window.localStorage.setItem(INTRO_KEY, dealKey);
    } catch {
      // Storage unavailable: the intro will show again after a refresh.
    }
    setIntroOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dealKey, screen]);

  // Computer takes its turn automatically with a brief natural beat
  useEffect(() => {
    if (state.phase !== 'COMPUTER_TURN' || previewLifeline !== null || introOpen) return;

    const startTime = performance.now();
    const view = toPublicGameView(state, RULES);
    const chosen = chooseComputerCard(view);
    const elapsed = performance.now() - startTime;
    const waitMs = Math.max(120, COMPUTER_MOVE_DELAY_MS - elapsed);

    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setRun((prev) => ({
        ...prev,
        hand: playCard(prev.hand, 'computer', chosen.id, RULES),
      }));
    }, waitMs);

    return () => clearPendingTimer();
  }, [
    state.phase,
    state.handNumber,
    state.trickHistory.length,
    state.currentTrick.length,
    state.restriction?.id,
    state.voidsClearedAfterTrick,
    previewLifeline,
    introOpen,
    clearPendingTimer,
  ]);

  // Brief pause after a completed trick so both cards and winner read clearly
  useEffect(() => {
    if (state.phase !== 'TRICK_COMPLETE') return;

    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setRun((prev) => advanceAfterTrick(prev, RULES));
    }, TRICK_RESOLVE_DELAY_MS);

    return () => clearPendingTimer();
  }, [state.phase, state.trickHistory.length, clearPendingTimer]);

  const bidOptions = useMemo(() => {
    const opts: number[] = [];
    for (let i = RULES.minBid; i <= RULES.maxBid; i += 1) opts.push(i);
    return opts;
  }, []);

  const effectiveTrumpSuit = state.modifiers.noTrumps ? null : state.trumpSuit;
  const trumpMeta = effectiveTrumpSuit ? SUIT_META[effectiveTrumpSuit] : null;
  const leadSuit =
    state.currentTrick.length > 0 ? state.currentTrick[0].card.suit : null;
  const mustFollowLead =
    state.phase === 'PLAYER_TURN' &&
    !state.modifiers.suitBreakNextTrick &&
    leadSuit !== null &&
    state.hands.player.some((c) => c.suit === leadSuit);

  const computerPlay =
    state.currentTrick.find((p) => p.by === 'computer')?.card ?? null;
  const playerPlay =
    state.currentTrick.find((p) => p.by === 'player')?.card ?? null;

  const trickDisplayNumber =
    state.phase === 'HAND_COMPLETE'
      ? RULES.handSize
      : state.phase === 'TRICK_COMPLETE' || state.phase === 'BETWEEN_TRICKS'
        ? state.trickHistory.length
        : Math.min(state.trickHistory.length + 1, RULES.handSize);

  const activeModLabels = useMemo(
    () => formatActiveModifiers(state.modifiers),
    [state.modifiers]
  );

  const showScore =
    hasActiveMultipliers(state.modifiers) ||
    state.playerPoints !== state.tricksWon.player ||
    Boolean(state.restriction?.usesEffectiveScore);

  const canUseChipsNow =
    run.chips.length > 0 &&
    state.pendingChoice === null &&
    (state.phase === 'PRE_TRICK_PAUSE' ||
      state.phase === 'BETWEEN_TRICKS' ||
      state.phase === 'BIDDING');

  const previewChip =
    previewChipId !== null
      ? (run.chips.find((c) => c.instanceId === previewChipId) ?? null)
      : null;

  const statusText = (() => {
    switch (state.phase) {
      case 'BIDDING':
        return '';
      case 'PRE_TRICK_PAUSE':
        if (upcomingLeader === 'player') {
          return run.chips.length > 0
            ? 'Play a bird or lead a card'
            : 'Lead a card to start';
        }
        return run.chips.length > 0
          ? 'Play any birds before Trick 1'
          : 'Ready to start Trick 1';
      case 'BETWEEN_TRICKS':
        if (upcomingLeader === 'player') {
          if (state.lastTrickWinner === 'player') {
            return run.chips.length > 0
              ? 'You won that trick — play a bird or lead a card'
              : 'You won that trick — lead a card';
          }
          return run.chips.length > 0
            ? 'Play a bird or lead a card'
            : 'Lead a card to continue';
        }
        return state.lastTrickWinner === 'player'
          ? run.chips.length > 0
            ? 'Computer will lead — play birds or continue'
            : 'Computer will lead — ready to continue'
          : run.chips.length > 0
            ? 'Computer won that trick — play birds or continue'
            : 'Computer won that trick — ready to continue';
      case 'COMPUTER_TURN':
        return state.currentTrick.length === 0
          ? 'Computer is leading'
          : 'Computer is playing';
      case 'PLAYER_TURN':
        if (mustFollowLead && leadSuit) {
          return `Follow ${SUIT_META[leadSuit].label}`;
        }
        return state.currentTrick.length === 0
          ? 'Your turn to lead'
          : 'Your turn';
      case 'TRICK_COMPLETE':
        return state.lastTrickWinner === 'player'
          ? 'You win the trick'
          : 'Computer wins the trick';
      case 'HAND_COMPLETE':
        return '';
    }
  })();

  const playerHandCount = state.hands.player.length;
  const handOverlapClass =
    playerHandCount >= 8
      ? '-space-x-5 sm:-space-x-3 md:-space-x-1'
      : playerHandCount >= 6
        ? '-space-x-3 sm:space-x-0 gap-0 sm:gap-1.5 md:gap-2.5'
        : 'gap-1 sm:gap-2.5 md:gap-4';

  const revealedSet = useMemo(
    () => new Set(state.modifiers.revealedComputerCardIds),
    [state.modifiers.revealedComputerCardIds]
  );

  // Home screen is shown first; the game table and its intro come after.
  if (screen === 'home') {
    return (
      <div className="h-dvh w-full max-w-full flex flex-col wood-rim text-[#F6EFE2] overflow-y-auto">
        <HomeScreen
          hasProgress={hasProgress}
          won={wonCount}
          onPlay={handlePlay}
          onNewRun={handleRestartRun}
          onLifeList={() => setLifeListOpen(true)}
        />
        <SiteFooter />
        {lifeListOpen && (
          <LifeListModal
            dataset={birdDataset}
            lifeList={lifeList}
            onSelectBird={(bird) => setInspectedBird(bird)}
            onClose={() => setLifeListOpen(false)}
          />
        )}
        {inspectedBird && (
          <BirdDetailModal
            bird={inspectedBird}
            regionNames={birdDataset.regionNames}
            earnedDate={lifeList.entries[inspectedBird.code]?.firstEarnedAt}
            onClose={() => setInspectedBird(null)}
          />
        )}
      </div>
    );
  }

  return (
    <div className="h-dvh w-full max-w-full flex flex-col wood-rim text-[#F6EFE2] overflow-hidden">
      {/* Top Bar: warm walnut wood, 3 clean zones, zero pills */}
      <header className="flex items-center justify-between gap-2 sm:gap-6 px-3 sm:px-6 md:px-8 h-11 sm:h-12 md:h-14 border-b border-[#1E140E]/45 shrink-0 min-w-0">
        <h1 className="font-display text-[15px] sm:text-lg md:text-xl font-semibold tracking-tight text-[#F6EFE2] whitespace-nowrap shrink-0">
          Wingtricks
        </h1>

        <div className="flex items-center gap-1.5 sm:gap-3 text-[11px] sm:text-sm text-[#DECDB8] tabular-nums whitespace-nowrap min-w-0">
          <span className="shrink-0">
            <span className="hidden sm:inline text-[#BCA890]">Hand </span>
            <strong className="font-semibold text-[#F6EFE2]">
              <span className="sm:hidden">H</span>
              {run.handNumber}
            </strong>
          </span>
          <span aria-hidden="true" className="text-[#F6EFE2]/25">
            ·
          </span>
          <span
            className="inline-flex items-center gap-1 shrink-0"
            aria-label={`${run.lives} of ${run.maxLives} lives remaining`}
          >
            <Shield
              className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#E3A659] fill-[#E3A659]/25"
              aria-hidden="true"
            />
            <strong className="font-semibold text-[#F6EFE2]">
              {run.lives}
            </strong>
            <span className="hidden md:inline text-[#BCA890]">
              /{run.maxLives}
            </span>
          </span>
          <span aria-hidden="true" className="text-[#F6EFE2]/25">
            ·
          </span>
          <span className="inline-flex items-center gap-1 shrink-0">
            {trumpMeta ? (
              <>
                <SuitIcon
                  suit={effectiveTrumpSuit!}
                  className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${trumpMeta.isOrange ? 'text-[#EC8B45]' : 'text-[#E7D8C4]'}`}
                />
                <span className="hidden md:inline">{trumpMeta.label}</span>
              </>
            ) : (
              <span className="text-[#BCA890]">NT</span>
            )}
          </span>
          <span aria-hidden="true" className="text-[#F6EFE2]/25">
            ·
          </span>
          <span className="shrink-0">
            <span className="hidden sm:inline text-[#BCA890]">Trick </span>
            <strong className="font-semibold text-[#F6EFE2]">
              {trickDisplayNumber}/{RULES.handSize}
            </strong>
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setScreen('home')}
            className="px-2 sm:px-2.5 py-1 sm:py-1.5 text-[11px] sm:text-xs font-medium text-[#EFE3CE] bg-[#2B1D14]/55 hover:bg-[#2B1D14]/80 border border-[#E7D8C4]/25 rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F6EFE2]"
          >
            Home
          </button>

          <button
            type="button"
            onClick={() => setLifeListOpen(true)}
            aria-label={`Open Life List (${wonCount} birds won)`}
            className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 sm:py-1.5 text-[11px] sm:text-xs font-medium text-[#EFE3CE] bg-[#2B1D14]/55 hover:bg-[#2B1D14]/80 border border-[#E7D8C4]/25 rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F6EFE2]"
          >
            <BookOpen className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#E3A659]" aria-hidden="true" />
            <span>
              {wonCount} won
            </span>
          </button>

          <button
            type="button"
            onClick={handleRestartRun}
            className="px-2.5 sm:px-3.5 py-1 sm:py-1.5 text-[11px] sm:text-sm font-medium text-[#FBF8F1] bg-accent hover:bg-accent-hover rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F6EFE2]"
          >
            New Run
          </button>
        </div>
      </header>

      {/* Main Field-Guide Parchment Table */}
      <main className="flex-1 min-h-0 min-w-0 p-1.5 sm:p-2.5 md:p-3 flex">
        <div className="parchment-surface flex-1 min-h-0 min-w-0 rounded-xl border border-[#7B6147]/35 shadow-[inset_0_0_52px_rgba(92,68,44,0.18)] text-ink px-2 sm:px-6 md:px-10 py-2 sm:py-3.5 md:py-4 [@media(max-height:500px)]:py-1 flex flex-col justify-between gap-1 sm:gap-2 overflow-hidden">
          {/* Top Zone: Computer Hand (shows peeked cards face-up) */}
          <section
            aria-label="Computer hand"
            className="flex flex-col items-center gap-1 sm:gap-1.5 shrink-0 min-w-0"
          >
            <div className="flex items-center gap-2 text-[11px] sm:text-sm text-ink-muted tabular-nums leading-none">
              <span className="font-semibold text-ink">Computer</span>
              <span aria-hidden="true" className="text-ink/25">
                ·
              </span>
              <span>
                {state.tricksWon.computer}{' '}
                {state.tricksWon.computer === 1 ? 'trick' : 'tricks'}
              </span>
            </div>
            <div className="w-full flex items-center justify-center gap-1 sm:gap-2 min-h-[calc(var(--card-w-opp)*1.4)]">
              {state.hands.computer.map((card) => {
                const isRevealed = revealedSet.has(card.id);
                return (
                  <PlayingCard
                    key={card.id}
                    card={isRevealed ? card : undefined}
                    faceDown={!isRevealed}
                    role="opp"
                    trumpBadge={isRevealed}
                  />
                );
              })}
              {state.hands.computer.length === 0 && (
                <div
                  style={{ width: 'var(--card-w-opp)' }}
                  className="playing-card-frame rounded-lg border border-dashed border-[#8E765B]/45 flex items-center justify-center text-[10px] text-ink-muted/70"
                >
                  Empty
                </div>
              )}
            </div>
          </section>

          {/* Center Zone: Trump/Deck + Active Trick / Hand Result */}
          <section className="flex-1 min-h-0 flex items-center justify-center">
            {state.phase === 'HAND_COMPLETE' && state.result ? (
              <div className="flex items-center justify-center gap-4 sm:gap-10 md:gap-14 w-full max-w-2xl">
                <div className="hidden sm:flex flex-col items-center gap-1.5 shrink-0">
                  <div className="relative flex items-center">
                    <div
                      aria-hidden="true"
                      style={{
                        width: 'var(--card-w-trump)',
                        transform: 'translate(-8%, 6%)',
                      }}
                      className="playing-card-frame absolute inset-0 rounded-md sm:rounded-lg bg-[#5A4638] border border-[#3E2F24]/50 shadow-[0_5px_12px_rgba(46,32,22,0.22)]"
                    />
                    <PlayingCard
                      card={state.trumpCard}
                      role="trump"
                      trumpBadge={Boolean(effectiveTrumpSuit)}
                      dimmed={state.modifiers.noTrumps}
                      className="relative rotate-[2deg]"
                    />
                  </div>
                  <span className="text-[11px] sm:text-xs text-ink-muted whitespace-nowrap">
                    {trumpMeta ? `Trump · ${trumpMeta.label}` : 'No trumps'}
                  </span>
                </div>

                <div className="flex flex-col items-center gap-2 sm:gap-2.5 py-3.5 px-5 sm:py-5 sm:px-8 rounded-xl bg-card/95 border border-[#B8A58D] shadow-[0_8px_22px_rgba(46,32,22,0.16)] text-center max-w-sm">
                  <h2 className="font-display text-xl sm:text-3xl font-semibold tracking-tight text-ink whitespace-nowrap">
                    {run.runOver
                      ? 'Run over'
                      : state.result.playerWon
                        ? 'You won'
                        : 'You lost'}
                  </h2>

                  <p className="text-xs sm:text-sm text-ink-muted tabular-nums">
                    {state.result.restrictionName
                      ? state.result.restrictionName
                      : `Called ${state.result.playerBid}`}
                    <span aria-hidden="true" className="mx-2 text-ink/25">
                      ·
                    </span>
                    Won {state.result.playerTricks}
                    {showScore && (
                      <>
                        <span aria-hidden="true" className="mx-2 text-ink/25">
                          ·
                        </span>
                        Score {state.result.playerPoints}
                      </>
                    )}
                  </p>

                  {state.result.playerWon && run.lastEarnedChip && (
                    <div className="pt-2 mt-0.5 border-t border-[#D6C8B2] text-xs sm:text-sm text-ink w-full">
                      {state.result.restrictionName === null &&
                        state.result.playerBid !== null && (
                          <div className="text-[11px] sm:text-xs text-ink-muted mb-1.5">
                            {state.result.playerPoints === state.result.playerBid
                              ? 'Exact call bonus'
                              : 'Within 1 of your call'}
                          </div>
                        )}
                      {run.lastEarnedChip.bird ? (
                        <button
                          type="button"
                          onClick={() => setInspectedBird(run.lastEarnedChip!.bird)}
                          className="w-full flex items-center gap-2.5 p-1.5 pr-2.5 rounded-lg bg-[#EFE8D8]/80 hover:bg-[#E7DEC8] border border-[#B8A58D] hover:border-accent transition-colors text-left cursor-pointer"
                        >
                          <BirdPhoto
                            src={run.lastEarnedChip.bird.imageUrl}
                            alt={run.lastEarnedChip.bird.common}
                            eager
                            className="w-11 h-11 rounded-md shrink-0 border border-[#C6B69E]/80"
                          />
                          <div className="min-w-0 flex-1 leading-tight">
                            <div className="text-[10px] font-semibold uppercase tracking-wide text-accent tabular-nums">
                              Logged L{run.lastEarnedChip.bird.level} bird
                            </div>
                            <div className="text-xs sm:text-sm font-semibold text-ink truncate">
                              {run.lastEarnedChip.bird.common}
                            </div>
                            <div className="text-[11px] text-ink-muted truncate">
                              {run.lastEarnedChip.def.name}
                            </div>
                          </div>
                          <Info
                            className="w-3.5 h-3.5 text-ink-muted/70 shrink-0"
                            aria-hidden="true"
                          />
                        </button>
                      ) : (
                        <>
                          <div className="font-semibold text-accent">
                            Earned L{run.lastEarnedChip.def.tier}:{' '}
                            {run.lastEarnedChip.def.name}
                          </div>
                          <div className="text-[11px] sm:text-xs text-ink-muted mt-0.5">
                            {run.lastEarnedChip.def.description}
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {!state.result.playerWon && !run.runOver && (
                    <p className="text-xs text-ink-muted tabular-nums">
                      Lives remaining: {run.lives}/{run.maxLives}
                    </p>
                  )}

                  {run.runOver && (
                    <p className="text-xs text-ink-muted tabular-nums">
                      Hands cleared: {run.handsCleared}
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={handleProceedAfterHand}
                    className="mt-1 px-4 sm:px-5 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold text-[#FBF8F1] bg-accent hover:bg-accent-hover rounded-md transition-colors duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
                  >
                    {run.runOver
                      ? 'Start New Run'
                      : state.result.playerWon
                        ? 'Next Hand'
                        : 'Retry Hand'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center gap-1 sm:gap-2 w-full">
                {/* Hand 1 Bidding Reward Pair (L1 for ±1, L2 for exact) */}
                {state.restriction === null && state.biddingRewards && (
                  <div className="flex items-center justify-center gap-2 sm:gap-3 px-1">
                    <RewardBirdSummary
                      bird={state.biddingRewards.l1}
                      label="±1 · L1"
                      onInspect={setInspectedBird}
                    />
                    <RewardBirdSummary
                      bird={state.biddingRewards.l2}
                      label="Exact · L2"
                      emphasis
                      onInspect={setInspectedBird}
                    />
                  </div>
                )}

                {/* Active Encounter Bird Summary Card (Hand 2+) */}
                {state.encounterBird ? (
                  <EncounterBirdSummary
                    bird={state.encounterBird}
                    onInspect={setInspectedBird}
                  />
                ) : (
                  state.restriction && (
                    <p
                      className="text-[11px] sm:text-xs md:text-sm text-center text-ink leading-snug max-w-xl px-2"
                      title={state.restriction.description}
                    >
                      <span className="font-semibold text-accent tabular-nums">
                        L{state.restriction.tier}
                      </span>
                      <span aria-hidden="true" className="mx-1.5 text-ink/25">
                        ·
                      </span>
                      <span className="font-semibold">
                        {state.restriction.name}
                      </span>
                      <span className="hidden sm:inline text-ink-muted">
                        {' '}
                        — {state.restriction.description}
                      </span>
                    </p>
                  )
                )}

                <div className="flex items-start justify-center gap-4 sm:gap-8 md:gap-14 w-full">
                  {/* Draw Deck + Revealed Trump */}
                  <div className="flex flex-col items-center gap-1 shrink-0">
                    <div className="relative flex items-center pl-[6px]">
                      <div
                        aria-hidden="true"
                        style={{
                          width: 'var(--card-w-trump)',
                          transform: 'translate(-10%, 6%)',
                        }}
                        className="playing-card-frame absolute top-0 left-[6px] rounded-md sm:rounded-lg bg-[#5A4638] border border-[#3E2F24]/50 shadow-[0_5px_12px_rgba(46,32,22,0.22)]"
                      />
                      <PlayingCard
                        card={state.trumpCard}
                        role="trump"
                        trumpBadge={Boolean(effectiveTrumpSuit)}
                        dimmed={state.modifiers.noTrumps}
                        className="relative rotate-[2deg]"
                      />
                    </div>
                    <div className="flex items-center gap-1 text-[10px] sm:text-xs text-ink-muted tabular-nums whitespace-nowrap">
                      {trumpMeta ? (
                        <>
                          <SuitIcon
                            suit={effectiveTrumpSuit!}
                            className={`w-3.5 h-3.5 ${trumpMeta.isOrange ? 'text-suit-orange' : 'text-suit-brown'}`}
                          />
                          <span className="text-ink font-medium">
                            <span className="hidden sm:inline text-ink-muted font-normal">
                              Trump ·{' '}
                            </span>
                            {trumpMeta.label}
                          </span>
                        </>
                      ) : (
                        <span>No trumps</span>
                      )}
                      <span className="hidden md:inline text-ink/25">·</span>
                      <span className="hidden md:inline">
                        {Math.max(0, state.deck.length - 1)} left
                      </span>
                    </div>
                  </div>

                  <div
                    aria-hidden="true"
                    className="self-stretch w-px bg-[#8E765B]/25 my-2"
                  />

                  {/* Active Trick Slots */}
                  <div className="flex items-start gap-2.5 sm:gap-5 md:gap-7 shrink-0">
                    <div className="flex flex-col items-center gap-1">
                      {computerPlay ? (
                        <PlayingCard
                          card={computerPlay}
                          role="center"
                          highlightWinner={
                            state.phase === 'TRICK_COMPLETE' &&
                            state.lastTrickWinner === 'computer'
                          }
                        />
                      ) : (
                        <div
                          style={{ width: 'var(--card-w-center)' }}
                          className="playing-card-frame rounded-lg border border-dashed border-[#8E765B]/55 bg-[#D8CBB2]/45"
                        />
                      )}
                      <span className="text-[10px] sm:text-xs text-ink-muted whitespace-nowrap">
                        Computer
                      </span>
                    </div>

                    <div className="flex flex-col items-center gap-1">
                      {playerPlay ? (
                        <PlayingCard
                          card={playerPlay}
                          role="center"
                          highlightWinner={
                            state.phase === 'TRICK_COMPLETE' &&
                            state.lastTrickWinner === 'player'
                          }
                        />
                      ) : (
                        <div
                          style={{ width: 'var(--card-w-center)' }}
                          className="playing-card-frame rounded-lg border border-dashed border-[#8E765B]/55 bg-[#D8CBB2]/45"
                        />
                      )}
                      <span className="text-[10px] sm:text-xs text-ink-muted whitespace-nowrap">
                        You
                      </span>
                    </div>
                  </div>
                </div>

                {/* Active Modifiers (unboxed inline text, shown only when active) */}
                {activeModLabels.length > 0 && (
                  <p className="text-[10px] sm:text-xs font-medium text-accent text-center tabular-nums leading-tight px-2">
                    {activeModLabels.join(' · ')}
                  </p>
                )}

                {/* Notice or Turn Prompt */}
                {(state.lastNotice || statusText) &&
                  state.pendingChoice === null && (
                    <p className="text-[11px] sm:text-sm font-medium text-ink text-center leading-tight min-h-[16px]">
                      {state.lastNotice ?? statusText}
                    </p>
                  )}
              </div>
            )}
          </section>

          {/* Inline Controls Bar: Pending Choice OR Bidding OR Chip Tray / Continue + Lifelines */}
          {state.phase !== 'HAND_COMPLETE' && (
            <section
              aria-label="Controls and power chips"
              className="flex flex-col items-center gap-1.5 shrink-0 min-w-0 w-full"
            >
              {/* Pending Choice: Discard */}
              {state.pendingChoice?.type === 'discard' && (
                <div className="flex flex-wrap items-center justify-center gap-2 text-xs sm:text-sm text-ink">
                  <span className="tabular-nums font-medium">
                    Select {state.pendingChoice.count} to discard (
                    {discardSelection.length}/{state.pendingChoice.count})
                  </span>
                  <button
                    type="button"
                    onClick={handleConfirmDiscard}
                    disabled={
                      discardSelection.length !== state.pendingChoice.count
                    }
                    className="px-3 py-1 rounded-md text-xs font-semibold bg-accent text-[#FBF8F1] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer hover:bg-accent-hover transition-colors"
                  >
                    Discard
                  </button>
                </div>
              )}

              {/* Pending Choice: Choose Trump Suit */}
              {state.pendingChoice?.type === 'chooseTrumpSuit' && (
                <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
                  <span className="text-xs sm:text-sm font-medium text-ink">
                    Choose trump:
                  </span>
                  {SUITS.map((suit) => (
                    <button
                      key={suit}
                      type="button"
                      onClick={() => handleSelectTrumpSuit(suit)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-card border border-[#B8A58D] hover:border-accent hover:bg-[#F5E9D6] transition-colors cursor-pointer ${
                        SUIT_META[suit].isOrange
                          ? 'text-suit-orange'
                          : 'text-suit-brown'
                      }`}
                    >
                      <SuitIcon suit={suit} className="w-3.5 h-3.5" />
                      <span>{SUIT_META[suit].label}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={handleCancelChoice}
                    className="px-2.5 py-1 rounded-md text-xs text-ink-muted hover:text-ink cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}

              {/* Pending Choice: Pick a Card in Hand */}
              {state.pendingChoice?.type === 'chooseHandCard' && (
                <div className="flex flex-wrap items-center justify-center gap-2 text-xs sm:text-sm text-ink">
                  <span className="font-medium">
                    {state.pendingChoice.prompt}
                  </span>
                  <button
                    type="button"
                    onClick={handleCancelChoice}
                    className="px-2.5 py-1 rounded-md text-xs text-ink-muted hover:text-ink border border-[#B8A58D] bg-card/60 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}

              {/* Hand 1 Bidding Row */}
              {state.pendingChoice === null && state.phase === 'BIDDING' && (
                <div
                  role="group"
                  aria-label="Call tricks"
                  className="flex flex-col sm:flex-row items-center justify-center gap-1.5 sm:gap-3"
                >
                  <span className="text-[11px] sm:text-sm text-ink whitespace-nowrap font-medium">
                    Call tricks{' '}
                    <span className="text-ink-muted font-normal">
                      (±1 ok · exact = L2)
                    </span>
                  </span>
                  <div className="flex items-center gap-1 sm:gap-1.5 p-1 rounded-lg bg-[#D8CBB2]/65 border border-[#B8A58D]/70">
                    {bidOptions.map((bid) => (
                      <button
                        key={bid}
                        type="button"
                        onClick={() => handleBid(bid)}
                        className="w-9 h-9 sm:w-10 sm:h-10 [@media(max-height:500px)]:w-8 [@media(max-height:500px)]:h-8 rounded-md text-xs sm:text-sm font-semibold tabular-nums text-ink bg-card hover:bg-accent hover:text-[#FBF8F1] border border-[#C6B69E]/70 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        {bid}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Bird Card Preview Confirmation Line */}
              {canUseChipsNow && previewChip && (
                <div className="flex flex-wrap items-center justify-center gap-2 px-2.5 py-1.5 rounded-lg bg-card/95 border border-accent/60 shadow-sm text-xs max-w-full">
                  {previewChip.bird && (
                    <BirdPhoto
                      src={previewChip.bird.imageUrl}
                      alt={previewChip.bird.common}
                      className="w-7 h-7 rounded shrink-0 border border-[#C6B69E]/70"
                      iconClassName="w-3.5 h-3.5"
                    />
                  )}
                  <span className="text-ink">
                    <strong className="text-accent">
                      L{previewChip.def.tier} ·{' '}
                      {previewChip.bird
                        ? `${previewChip.bird.common} (${previewChip.def.name})`
                        : previewChip.def.name}
                    </strong>
                    : {previewChip.def.description}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {previewChip.bird && (
                      <button
                        type="button"
                        onClick={() => setInspectedBird(previewChip.bird)}
                        className="px-2 py-1 rounded text-ink-muted hover:text-ink border border-[#C6B69E] cursor-pointer"
                      >
                        Info
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleUseChip(previewChip.instanceId)}
                      className="px-2.5 py-1 rounded bg-accent text-[#FBF8F1] font-semibold hover:bg-accent-hover cursor-pointer"
                    >
                      Use
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewChipId(null)}
                      className="px-2 py-1 rounded text-ink-muted hover:text-ink cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {/* Chip Tray + Continue Button during pauses */}
              {state.pendingChoice === null &&
                isPausePhase &&
                (run.chips.length > 0 || upcomingLeader === 'computer') && (
                  <div className="flex items-center justify-center gap-2 w-full max-w-full">
                    {run.chips.length > 0 && (
                      <div className="flex items-center gap-1.5 overflow-x-auto max-w-full py-0.5 px-1">
                        {run.chips.map((chip) => {
                          const isSelected = previewChipId === chip.instanceId;
                          return (
                            <div
                              key={chip.instanceId}
                              className={`flex items-center rounded-md border shrink-0 transition-colors overflow-hidden ${
                                isSelected
                                  ? 'bg-accent text-[#FBF8F1] border-accent'
                                  : 'bg-card/90 text-ink border-[#B8A58D] hover:border-accent'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setPreviewLifeline(null);
                                  setPreviewChipId(
                                    isSelected ? null : chip.instanceId
                                  );
                                }}
                                className="flex items-center gap-1.5 pl-1 pr-2 py-1 text-[11px] sm:text-xs font-medium whitespace-nowrap cursor-pointer"
                              >
                                {chip.bird && (
                                  <BirdPhoto
                                    src={chip.bird.imageUrl}
                                    alt={chip.bird.common}
                                    className="w-5 h-5 rounded-sm shrink-0 border border-[#2E2016]/15"
                                    iconClassName="w-3 h-3"
                                  />
                                )}
                                <span className="tabular-nums opacity-75">
                                  L{chip.def.tier}
                                </span>
                                <span className="max-w-[92px] sm:max-w-[120px] truncate">
                                  {chip.def.shortLabel}
                                </span>
                              </button>
                              {chip.bird && (
                                <button
                                  type="button"
                                  aria-label={`Inspect ${chip.bird.common}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setInspectedBird(chip.bird);
                                  }}
                                  className={`pr-1.5 pl-1 py-1.5 border-l cursor-pointer transition-colors ${
                                    isSelected
                                      ? 'border-[#FBF8F1]/25 text-[#FBF8F1]/90 hover:text-white'
                                      : 'border-[#C6B69E]/60 text-ink-muted hover:text-accent'
                                  }`}
                                >
                                  <Info className="w-3 h-3" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {upcomingLeader === 'computer' && (
                      <button
                        type="button"
                        onClick={handleStartNextTrick}
                        className="px-3.5 sm:px-4 py-1.5 rounded-md text-[11px] sm:text-xs font-semibold bg-accent text-[#FBF8F1] hover:bg-accent-hover whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {state.phase === 'PRE_TRICK_PAUSE'
                          ? 'Start Trick 1'
                          : 'Next Trick'}
                      </button>
                    )}
                  </div>
                )}

              {/* Lifeline Confirmation Strip */}
              {previewLifeline !== null &&
                run.lives > 1 &&
                state.pendingChoice === null && (
                  <div className="flex flex-wrap items-center justify-center gap-2 px-3 py-1.5 rounded-lg bg-card/95 border border-danger/50 shadow-sm text-xs max-w-full">
                    <span className="text-ink">
                      {previewLifeline === 'hand'
                        ? `Sacrifice 1 life to redraw your ${state.hands.player.length} ${state.hands.player.length === 1 ? 'card' : 'cards'}?`
                        : `Sacrifice 1 life for a new L${state.encounterBird?.level ?? state.restriction?.tier ?? 1} bird?`}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={handleConfirmLifeline}
                        className="px-2.5 py-1 rounded bg-danger text-[#FBF8F1] font-semibold hover:bg-[#822618] cursor-pointer"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewLifeline(null)}
                        className="px-2 py-1 rounded text-ink-muted hover:text-ink cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

              {/* Lifelines Row (spend 1 life when > 1 life left) */}
              {run.lives > 1 &&
                state.pendingChoice === null &&
                state.phase !== 'TRICK_COMPLETE' &&
                (state.hands.player.length > 0 || state.restriction !== null) && (
                  <div className="flex items-center justify-center gap-1.5 sm:gap-2">
                    {state.hands.player.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewChipId(null);
                          setPreviewLifeline(
                            previewLifeline === 'hand' ? null : 'hand'
                          );
                        }}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] sm:text-xs border transition-colors whitespace-nowrap cursor-pointer ${
                          previewLifeline === 'hand'
                            ? 'bg-danger text-[#FBF8F1] border-danger'
                            : 'bg-[#E6DAC4]/80 text-ink border-[#B8A58D] hover:border-accent hover:bg-card'
                        }`}
                      >
                        <span>Redraw Hand</span>
                        {previewLifeline !== 'hand' && (
                          <span className="inline-flex items-center gap-0.5 text-accent font-medium tabular-nums">
                            <span>−1</span>
                            <Shield
                              className="w-2.5 h-2.5 fill-accent/20"
                              aria-hidden="true"
                            />
                          </span>
                        )}
                      </button>
                    )}

                    {state.restriction !== null && (
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewChipId(null);
                          setPreviewLifeline(
                            previewLifeline === 'restriction'
                              ? null
                              : 'restriction'
                          );
                        }}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] sm:text-xs border transition-colors whitespace-nowrap cursor-pointer ${
                          previewLifeline === 'restriction'
                            ? 'bg-danger text-[#FBF8F1] border-danger'
                            : 'bg-[#E6DAC4]/80 text-ink border-[#B8A58D] hover:border-accent hover:bg-card'
                        }`}
                      >
                        <span>New Restriction</span>
                        {previewLifeline !== 'restriction' && (
                          <span className="inline-flex items-center gap-0.5 text-accent font-medium tabular-nums">
                            <span>−1</span>
                            <Shield
                              className="w-2.5 h-2.5 fill-accent/20"
                              aria-hidden="true"
                            />
                          </span>
                        )}
                      </button>
                    )}
                  </div>
                )}
            </section>
          )}

          {/* Bottom Zone: Player Hand */}
          <section
            aria-label="Your hand"
            className="flex flex-col items-center gap-1 sm:gap-1.5 shrink-0 min-w-0 w-full"
          >
            <div
              className={`w-full flex items-center justify-center ${handOverlapClass} min-h-[calc(var(--card-w-hand)*1.4)]`}
            >
              {state.hands.player.map((card) => {
                const isDiscard = state.pendingChoice?.type === 'discard';
                const isCardTarget =
                  state.pendingChoice?.type === 'chooseHandCard';
                const isPlayTurn =
                  state.phase === 'PLAYER_TURN' || canLeadFromPause;
                const isLegal = isPlayTurn && legalPlayerCardIds.has(card.id);
                const isInteractive = isDiscard || isCardTarget || isLegal;
                const isDimmed = isPlayTurn && !isLegal;
                const isSelected =
                  isDiscard && discardSelection.includes(card.id);

                return (
                  <PlayingCard
                    key={card.id}
                    card={card}
                    role="hand"
                    playable={isInteractive}
                    dimmed={isDimmed}
                    selected={isSelected}
                    onClick={
                      isInteractive ? () => handleCardClick(card.id) : undefined
                    }
                  />
                );
              })}
              {state.hands.player.length === 0 && (
                <div
                  style={{ width: 'var(--card-w-hand)' }}
                  className="playing-card-frame rounded-lg border border-dashed border-[#8E765B]/45 flex items-center justify-center text-[10px] text-ink-muted/70"
                >
                  Empty
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 text-[11px] sm:text-sm text-ink-muted tabular-nums leading-none">
              <span className="font-semibold text-ink">You</span>
              <span aria-hidden="true" className="text-ink/25">
                ·
              </span>
              <span>
                {state.tricksWon.player}{' '}
                {state.tricksWon.player === 1 ? 'trick' : 'tricks'}
              </span>
              {showScore && (
                <>
                  <span aria-hidden="true" className="text-ink/25">
                    ·
                  </span>
                  <span className="font-medium text-accent">
                    Score {state.playerPoints}
                  </span>
                </>
              )}
              {state.playerBid !== null && (
                <>
                  <span aria-hidden="true" className="text-ink/25">
                    ·
                  </span>
                  <span>Target {state.playerBid}</span>
                </>
              )}
            </div>
          </section>
        </div>
      </main>

      <SiteFooter />

      {lifeListOpen && (
        <LifeListModal
          dataset={birdDataset}
          lifeList={lifeList}
          onSelectBird={(bird) => setInspectedBird(bird)}
          onClose={() => setLifeListOpen(false)}
        />
      )}

      {introOpen && state.encounterBird && (
        <BirdDetailModal
          bird={state.encounterBird}
          regionNames={birdDataset.regionNames}
          intro={{
            isNewBird: !lifeList.entries[state.encounterBird.code],
          }}
          onClose={() => setIntroOpen(false)}
        />
      )}

      {inspectedBird && (
        <BirdDetailModal
          bird={inspectedBird}
          regionNames={birdDataset.regionNames}
          earnedDate={lifeList.entries[inspectedBird.code]?.firstEarnedAt}
          onClose={() => setInspectedBird(null)}
        />
      )}
    </div>
  );
}
