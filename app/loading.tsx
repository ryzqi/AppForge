import { LoaderCircle } from 'lucide-react';

export default function Loading() {
  return (
    <main className="appforge-shell grid min-h-screen place-items-center">
      <div className="flex items-center gap-2 text-[11px] text-slate-500">
        <LoaderCircle size={14} className="animate-spin text-violet-200" /> Loading AppForge…
      </div>
    </main>
  );
}