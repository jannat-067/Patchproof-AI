export default function Footer() {
  return (
    <footer className="mt-auto border-t border-zinc-800 bg-[#090b10]">
      <div className="mx-auto flex w-full max-w-7xl flex-col items-center justify-between gap-3 px-5 py-4 sm:flex-row lg:px-8">
        <div className="flex items-center gap-3">
          <img
            src="/tasync.png"
            alt="TASync team logo"
            className="h-10 w-16 shrink-0 object-contain"
          />
          <span className="text-sm font-medium text-zinc-300">
            Built by TASync
          </span>
        </div>
        <nav
          aria-label="Legal"
          className="flex items-center gap-4 text-xs text-zinc-400"
        >
          <a className="transition hover:text-cyan-300" href="/terms">
            Terms
          </a>
          <a className="transition hover:text-cyan-300" href="/privacy">
            Privacy
          </a>
        </nav>
        <span className="text-xs text-zinc-500">
          &copy; 2026 shaikat020 &amp; TASync
          <span aria-hidden="true"> &middot; </span>
          MIT License
        </span>
      </div>
    </footer>
  )
}
