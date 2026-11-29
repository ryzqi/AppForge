import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="appforge-shell grid min-h-screen place-items-center px-6">
      <div className="w-full max-w-[420px] text-center">
        <div className="kicker">404</div>
        <h1 className="mt-2 text-[18px] font-semibold tracking-tight">This page is not part of a build</h1>
        <p className="mt-2 text-[11px] leading-6 text-slate-400">
          The project, version, or share link you followed does not exist anymore.
        </p>
        <div className="mt-6 flex items-center justify-center gap-2">
          <Link href="/" className="primary-cta">Start a new app</Link>
          <Link href="/demo" className="secondary-cta">Open the demo</Link>
        </div>
      </div>
    </main>
  );
}