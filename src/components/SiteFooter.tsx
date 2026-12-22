import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

export function SiteFooter() {
  const [open, setOpen] = useState(true);

  return (
    <footer className="max-w-3xl mx-auto px-4 pb-6 pt-2 text-center text-xs text-ink-muted leading-relaxed">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={open ? 'Hide footer' : 'Show footer'}
        className="mx-auto mb-1 flex items-center justify-center w-7 h-7 rounded-full hover:bg-[#7B6147]/15 text-ink-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85021]"
      >
        {open ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
      </button>

      {open && (
        <>
          <p>
            Open-source personal web project built by me, Chris Jones (stopherjones). For more information, see{' '}
            <a
              href="https://stopherjones.github.io/about.html"
              className="underline underline-offset-2 hover:text-ink"
            >
              About Me
            </a>
          </p>
          <p className="mt-1">
            <a href="rules.html" className="underline underline-offset-2 hover:text-ink">Rules</a>
            {' · '}
            <a href="privacy.html" className="underline underline-offset-2 hover:text-ink">Privacy</a>
          </p>
        </>
      )}
    </footer>
  );
}
