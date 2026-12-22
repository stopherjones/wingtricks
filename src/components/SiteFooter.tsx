export function SiteFooter() {
  return (
    <footer className="max-w-3xl mx-auto px-4 pb-6 pt-2 text-center text-xs text-ink-muted leading-relaxed">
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
    </footer>
  );
}
