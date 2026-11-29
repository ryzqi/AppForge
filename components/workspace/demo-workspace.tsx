'use client';

import { useRouter } from 'next/navigation';
import { ArrowLeft, ExternalLink, Layers3, Sparkles } from 'lucide-react';
import { PreviewFrame } from '@/components/preview/preview-frame';
import { paperflowFiles } from '@/lib/demo/paperflow';

const safeFiles = {
  html: paperflowFiles['index.html'],
  css: paperflowFiles['styles.css'],
  js: paperflowFiles['app.js'],
};

export function DemoWorkspace() {
  const router = useRouter();
  return (
    <main className="appforge-shell min-h-screen">
      <header className="flex h-[62px] items-center justify-between border-b border-white/[.08] px-5 md:px-8">
        <div className="flex items-center gap-3"><button onClick={() => router.push('/')} className="rounded-lg p-2 text-slate-400 hover:bg-white/[.06]"><ArrowLeft size={15}/></button><span className="brand-wordmark"><span className="brand-glyph">A</span><span>appforge</span></span><span className="hidden text-slate-600 sm:inline">/</span><span className="hidden text-[11px] font-semibold text-slate-300 sm:inline">PaperFlow demo</span></div>
        <div className="flex items-center gap-2"><span className="rounded-full border border-emerald-300/15 bg-emerald-300/[.06] px-3 py-1.5 text-[9px] font-semibold text-emerald-200">Interactive example</span><button onClick={() => router.push('/')} className="primary-cta !py-2">Build your own <ExternalLink size={12}/></button></div>
      </header>
      <div className="mx-auto max-w-[1440px] px-4 py-5 md:px-7">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><div className="kicker">GENERATED APPLICATION EXAMPLE</div><h1 className="mt-1 text-[18px] font-semibold tracking-tight">PaperFlow — Research workspace</h1><p className="mt-1 text-[10px] text-slate-500">A sample app showing real UI interactions and browser-persisted demo data.</p></div><div className="flex items-center gap-2 text-[10px] text-slate-500"><Layers3 size={13} className="text-violet-200"/> HTML · CSS · Vanilla JS</div></div>
        <div className="h-[calc(100vh-150px)] min-h-[570px] overflow-hidden rounded-xl border border-white/10 bg-white shadow-2xl"><PreviewFrame files={safeFiles} projectId="paperflow-demo" storageMode="local"/></div>
        <div className="mt-3 flex items-center gap-2 text-[9px] text-slate-600"><Sparkles size={11}/> Demo data is stored in this browser. Create a project to generate your own application with AI.</div>
      </div>
    </main>
  );
}
