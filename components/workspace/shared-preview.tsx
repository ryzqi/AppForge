'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ExternalLink, LoaderCircle, ShieldCheck, Sparkles } from 'lucide-react';
import { PreviewFrame, type SafePreviewFiles } from '@/components/preview/preview-frame';

export function SharedPreview({ token }: { token: string }) {
  const router = useRouter();
  const [files, setFiles] = useState<SafePreviewFiles | null>(null);
  const [version, setVersion] = useState<number | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    void (async () => {
      try {
        const response = await fetch(`/api/share/${token}`, { cache: 'no-store' });
        const result = await response.json();
        if (!response.ok) throw new Error(result?.error?.message || 'This shared app is unavailable.');
        setFiles(result.data.files); setVersion(result.data.versionNo);
      } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to load this shared app.'); }
    })();
  }, [token]);
  return <main className="appforge-shell min-h-screen"><header className="flex h-[60px] items-center justify-between border-b border-white/[.08] px-5"><div className="flex items-center gap-3"><span className="brand-wordmark"><span className="brand-glyph">A</span><span>appforge</span></span><span className="text-[10px] text-slate-600">Shared application · v{version ?? '—'}</span></div><button onClick={() => router.push('/')} className="secondary-cta !py-2"><ExternalLink size={12}/> Build your own</button></header><div className="mx-auto max-w-[1440px] p-4 md:p-6">{files ? <><div className="mb-3 flex items-center gap-2 rounded-lg border border-violet-300/15 bg-violet-300/[.05] px-3 py-2 text-[10px] text-violet-100/80"><Sparkles size={12} className="text-violet-200"/> Shared demo — the app runs fully, but its data stays in this page session.</div><div className="h-[calc(100vh-146px)] min-h-[500px] overflow-hidden rounded-xl border border-white/10 bg-white"><PreviewFrame files={files} projectId="shared-preview" storageMode="shared"/></div></> : <div className="grid min-h-[60vh] place-items-center text-center">{error ? <div><ShieldCheck className="mx-auto mb-3 text-rose-300"/><p className="text-[12px] text-rose-200">{error}</p></div> : <div><LoaderCircle className="mx-auto mb-3 animate-spin text-violet-200"/><p className="text-[11px] text-slate-500">Loading shared application…</p></div>}</div>}</div></main>;
}
