'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { CircleAlert, RotateCcw } from 'lucide-react';

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const router = useRouter();
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="appforge-shell grid min-h-screen place-items-center px-6">
      <div className="w-full max-w-[420px] text-center">
        <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl border border-rose-300/15 bg-rose-300/[.08] text-rose-200">
          <CircleAlert size={24} />
        </div>
        <h1 className="text-[18px] font-semibold tracking-tight">Something broke on this screen</h1>
        <p className="mt-2 text-[11px] leading-6 text-slate-400">
          Saved projects and versions are untouched. Retry the view, or go back to the workspace list.
          {error.digest ? <span className="mt-2 block text-[10px] text-slate-600">Reference: {error.digest}</span> : null}
        </p>
        <div className="mt-6 flex items-center justify-center gap-2">
          <button onClick={reset} className="primary-cta"><RotateCcw size={12} /> Retry</button>
          <button onClick={() => router.push('/')} className="secondary-cta">Back to home</button>
        </div>
      </div>
    </main>
  );
}