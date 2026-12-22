import { BookOpen, Play, RotateCcw } from 'lucide-react';

interface HomeScreenProps {
  hasProgress: boolean;
  discovered: number;
  total: number;
  onPlay: () => void;
  onNewRun: () => void;
  onLifeList: () => void;
}

export function HomeScreen({
  hasProgress,
  discovered,
  total,
  onPlay,
  onNewRun,
  onLifeList,
}: HomeScreenProps) {
  return (
    <main className="flex-1 min-h-0 flex items-center justify-center p-4">
      <section className="w-full max-w-md parchment-surface rounded-xl border border-[#7B6147]/55 shadow-[0_20px_50px_rgba(24,15,9,0.35)] text-ink p-6 sm:p-8 flex flex-col gap-5">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold leading-tight">
            Wingtricks.
          </h1>
          <p className="mt-2 text-sm text-ink-muted leading-relaxed">
            A five-card trick-taking game. Each hand draws a bird card from a list of recent global sightings. Each bird has a win condition which grants a power that can be used in future hands.
          </p>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onPlay}
            className="flex items-center justify-center gap-2 w-full px-4 py-2.5 rounded-md bg-accent hover:bg-accent-hover text-[#FBF8F1] font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85021]"
          >
            <Play className="w-4 h-4" aria-hidden="true" />
            {hasProgress ? 'Continue' : 'Start'}
          </button>

          {hasProgress && (
            <button
              type="button"
              onClick={onNewRun}
              className="flex items-center justify-center gap-2 w-full px-4 py-2.5 rounded-md border border-[#7B6147]/55 hover:bg-[#7B6147]/10 text-ink font-medium cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85021]"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              New Run
            </button>
          )}

          <button
            type="button"
            onClick={onLifeList}
            className="flex items-center justify-center gap-2 w-full px-4 py-2.5 rounded-md border border-[#7B6147]/55 hover:bg-[#7B6147]/10 text-ink font-medium cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85021]"
          >
            <BookOpen className="w-4 h-4 text-[#B85021]" aria-hidden="true" />
            Life List
            <span className="ml-1 text-xs text-ink-muted tabular-nums">
              {discovered}/{total}
            </span>
          </button>
        </div>

        <p className="text-xs text-ink-muted text-center">
          New here? Read the <a href="rules.html" className="underline underline-offset-2 text-accent">rules</a>.
        </p>
      </section>
    </main>
  );
}
