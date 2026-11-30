import Link from 'next/link';
import {
  Aperture,
  ArrowRight,
  FolderGit2,
  Images,
  Share2,
  Sparkles,
} from 'lucide-react';

export default function HomePage() {
  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      <header className="border-b border-zinc-800/80 bg-zinc-950/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400">
              <Aperture className="h-5 w-5" />
            </span>
            <span className="text-lg font-semibold tracking-tight">
              PhotoPi
            </span>
          </Link>

          <nav className="flex items-center gap-2 sm:gap-3">
            <Link
              href="/login"
              className="rounded-lg px-3.5 py-2 text-sm font-medium text-zinc-300 transition hover:bg-zinc-900 hover:text-white"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-sm font-medium text-zinc-100 transition hover:border-zinc-600 hover:bg-zinc-800"
            >
              Create account
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400"
            >
              <span>Dashboard</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6 sm:py-28">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-300 mb-6">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Release 1 · Core Studio Gallery</span>
            </div>

            <h1 className="text-4xl font-semibold tracking-tight text-white sm:text-6xl leading-[1.1]">
              Deliver high-speed client galleries straight from Google Drive.
            </h1>

            <p className="mt-6 text-lg text-zinc-400 leading-relaxed max-w-2xl">
              Connect a shoot folder, generate optimized web previews in the
              background, and share a private, mobile-first gallery link with
              your clients in seconds.
            </p>

            <div className="mt-10 flex flex-wrap items-center gap-4">
              <Link
                href="/register"
                className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-6 py-3 text-sm font-semibold text-zinc-950 shadow-lg shadow-amber-500/10 transition hover:bg-amber-400"
              >
                <span>Start your studio</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-6 py-3 text-sm font-medium text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-800"
              >
                Sign in to workspace
              </Link>
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-2 rounded-xl border border-zinc-800/70 px-5 py-3 text-sm font-medium text-zinc-400 transition hover:border-zinc-700 hover:text-zinc-200"
              >
                Open Dashboard
              </Link>
            </div>
          </div>

          <div className="mt-20 grid gap-6 sm:grid-cols-3">
            <div className="rounded-2xl border border-zinc-800/80 bg-zinc-900/50 p-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-800 text-amber-400 mb-4">
                <FolderGit2 className="h-5 w-5" />
              </div>
              <h2 className="text-base font-semibold text-zinc-100">
                Async Drive Import
              </h2>
              <p className="mt-2 text-sm text-zinc-400 leading-relaxed">
                Paste any Google Drive folder URL (or use our built-in demo
                folder) with live import progress and one-click retries.
              </p>
            </div>

            <div className="rounded-2xl border border-zinc-800/80 bg-zinc-900/50 p-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-800 text-amber-400 mb-4">
                <Images className="h-5 w-5" />
              </div>
              <h2 className="text-base font-semibold text-zinc-100">
                Optimized Variants
              </h2>
              <p className="mt-2 text-sm text-zinc-400 leading-relaxed">
                Lazy-loaded grid thumbnails paired with crisp full-screen
                lightbox previews and keyboard navigation.
              </p>
            </div>

            <div className="rounded-2xl border border-zinc-800/80 bg-zinc-900/50 p-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-800 text-amber-400 mb-4">
                <Share2 className="h-5 w-5" />
              </div>
              <h2 className="text-base font-semibold text-zinc-100">
                Zero-Login Client Link
              </h2>
              <p className="mt-2 text-sm text-zinc-400 leading-relaxed">
                Share a tokenized public gallery link with clients—no account
                required, with instant toggle control from your studio.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
