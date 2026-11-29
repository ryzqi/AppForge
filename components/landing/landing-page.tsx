'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, Bot, Check, Code2, Layers3, Sparkles, WandSparkles } from 'lucide-react';
import { motion } from 'framer-motion';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

const examples = [
  { label: 'Research workspace', prompt: 'Build a research workspace to manage papers, projects, tasks, and experiments with a clean analytics dashboard.' },
  { label: 'Personal CRM', prompt: 'Create a personal CRM to track contacts, notes, follow-ups, and relationship history.' },
  { label: 'SaaS dashboard', prompt: 'Build a SaaS analytics dashboard with revenue metrics, customer activity, and a filterable transactions table.' },
];

function titleFromPrompt(prompt: string) {
  const cleaned = prompt.replace(/^(build|create|make|design)\s+(me\s+)?(a|an|the)?\s*/i, '').trim();
  return (cleaned.split(/[.!?\n]/)[0] || 'Untitled App').slice(0, 72);
}

export function LandingPage() {
  const router = useRouter();
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [projects, setProjects] = useState<Array<{ id: string; name: string; updated_at: string; status: string }>>([]);
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);

  useEffect(() => {
    if (!configured) return;
    void (async () => {
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) await supabase.auth.signInAnonymously();
        const response = await fetch('/api/projects');
        if (response.ok) {
          const result = await response.json();
          setProjects(result.data ?? []);
        }
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Could not initialize your workspace.');
      }
    })();
  }, [configured]);

  async function createApp(value = prompt) {
    const idea = value.trim();
    if (idea.length < 8) {
      setError('Add a little more detail so your AI team can plan a useful first version.');
      return;
    }
    if (!configured) {
      setError('Connect Supabase and add the environment variables to create a persistent project. You can still explore the PaperFlow demo.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const supabase = createSupabaseBrowserClient();
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        const { error: authError } = await supabase.auth.signInAnonymously();
        if (authError) throw authError;
      }
      const response = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: titleFromPrompt(idea), description: idea.slice(0, 500) }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error?.message || 'Project could not be created.');
      router.push(`/workspace/${result.data.id}?prompt=${encodeURIComponent(idea)}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Something went wrong. Please try again.');
      setBusy(false);
    }
  }

  return (
    <main className="appforge-shell min-h-screen overflow-hidden">
      <div className="mx-auto max-w-[1180px] px-6 pb-14 pt-7 md:px-10">
        <header className="flex items-center justify-between">
          <div className="brand-wordmark"><span className="brand-glyph">A</span><span>appforge</span></div>
          <div className="flex items-center gap-3 text-[11px] text-slate-400"><span className="hidden sm:inline">A small team of agents. A real working app.</span><span className="rounded-full border border-white/10 px-3 py-1.5 text-slate-300">Early access demo</span></div>
        </header>

        <section className="landing-grid mx-auto max-w-[1080px] pb-10 pt-20 md:pt-28">
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .55 }}>
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-violet-300/15 bg-violet-300/[.06] px-3 py-1.5 text-[10px] font-semibold tracking-wide text-violet-200"><Sparkles size={12}/> MULTI-AGENT APP BUILDER</div>
            <h1 className="max-w-[650px] text-[48px] font-semibold leading-[1.08] tracking-[-.055em] text-white md:text-[60px]">From idea to<br/><span className="bg-gradient-to-r from-[#d3c6ff] via-[#a994f6] to-[#77d6b5] bg-clip-text text-transparent">working application.</span></h1>
            <p className="mt-6 max-w-[490px] text-[14px] leading-7 text-slate-400">Describe what you want to build. Your AI product team plans it, designs it, writes the code, and brings it to life in a live preview.</p>
            <div className="mt-8 flex flex-wrap gap-5 text-[11px] text-slate-400">
              <span className="flex items-center gap-2"><Check size={13} className="text-emerald-300"/> Real HTML, CSS & JavaScript</span>
              <span className="flex items-center gap-2"><Check size={13} className="text-emerald-300"/> Editable with natural language</span>
              <span className="flex items-center gap-2"><Check size={13} className="text-emerald-300"/> Versioned project history</span>
            </div>
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .6, delay: .12 }} className="relative">
            <div className="absolute -inset-8 rounded-[40px] bg-violet-500/[.08] blur-3xl" />
            <div className="glass-panel relative rounded-2xl p-4 shadow-glow">
              <div className="mb-4 flex items-center justify-between px-1"><div className="flex items-center gap-2"><div className="flex gap-1"><i className="h-2 w-2 rounded-full bg-rose-400/70"/><i className="h-2 w-2 rounded-full bg-amber-300/70"/><i className="h-2 w-2 rounded-full bg-emerald-300/70"/></div><span className="ml-2 text-[10px] text-slate-500">New project</span></div><span className="text-[10px] text-slate-500">Step 01 / 05</span></div>
              <div className="rounded-xl border border-white/10 bg-[#0d121c] p-4">
                <div className="mb-3 flex items-center gap-2 text-[11px] font-semibold text-slate-200"><WandSparkles size={14} className="text-violet-300"/> What would you like to build?</div>
                <textarea maxLength={12000} value={prompt} onChange={(event) => setPrompt(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void createApp(); } }} placeholder="A research workspace to organize papers, projects, experiments, and tasks…" className="min-h-[132px] w-full resize-none bg-transparent text-[12px] leading-6 text-slate-200 outline-none placeholder:text-slate-600" />
                <div className="mt-3 flex items-center justify-between border-t border-white/[.07] pt-3"><span className="text-[10px] text-slate-600">Be specific. Your team will handle the details.</span><button onClick={() => void createApp()} disabled={busy} className="primary-cta">{busy ? 'Creating…' : 'Build my app'} <ArrowUpRight size={14}/></button></div>
              </div>
              <div className="mt-4 flex items-center gap-2 px-1 text-[10px] text-slate-500"><span className="flex h-5 w-5 items-center justify-center rounded-md bg-violet-400/10 text-violet-200"><Bot size={12}/></span> Your team: Product · Architecture · Engineering · QA</div>
              <div className="mt-4 flex flex-wrap gap-2">{examples.map((example) => <button key={example.label} className="example-chip" onClick={() => setPrompt(example.prompt)}>{example.label}</button>)}</div>
            </div>
            {error ? <div className="relative mt-3 rounded-lg border border-rose-300/20 bg-rose-300/[.06] px-3 py-2 text-[11px] text-rose-200">{error}</div> : null}
          </motion.div>
        </section>

        <section className="mx-auto max-w-[1080px] border-t border-white/[.07] pt-8">
          <div className="mb-5 flex items-end justify-between"><div><div className="kicker">START WITH SOMETHING REAL</div><h2 className="mt-2 text-[17px] font-semibold tracking-tight">Explore a working example</h2></div><span className="text-[10px] text-slate-500">No setup required</span></div>
          <button onClick={() => router.push('/demo')} className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-5 rounded-2xl border border-white/[.09] bg-gradient-to-r from-[#171d2a] to-[#111722] p-5 text-left transition hover:border-violet-300/25 hover:from-[#1b2132]">
            <div className="flex items-center gap-4"><div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-violet-300/15 bg-violet-300/[.08] text-violet-200"><Layers3 size={21}/></div><div><div className="flex items-center gap-2"><strong className="text-[13px]">PaperFlow — Research workspace</strong><span className="rounded-full bg-emerald-300/10 px-2 py-0.5 text-[9px] font-semibold text-emerald-200">Live demo</span></div><p className="mt-1 text-[11px] text-slate-500">A working research dashboard with papers, projects, tasks, and experiment tracking.</p></div></div><div className="flex items-center gap-2 text-[11px] font-semibold text-violet-200">Open demo <ArrowUpRight size={15} className="transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5"/></div>
          </button>
        </section>

        {projects.length > 0 ? <section className="mx-auto mt-9 max-w-[1080px]"><div className="mb-4 flex items-center justify-between"><div><div className="kicker">PICK UP WHERE YOU LEFT OFF</div><h2 className="mt-2 text-[16px] font-semibold">Recent projects</h2></div><span className="text-[10px] text-slate-500">{projects.length} saved</span></div><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{projects.slice(0,6).map((project) => <button key={project.id} onClick={() => router.push(`/workspace/${project.id}`)} className="rounded-xl border border-white/[.08] bg-white/[.025] p-4 text-left transition hover:border-violet-300/25 hover:bg-white/[.045]"><div className="mb-3 flex items-center justify-between"><Code2 size={16} className="text-violet-200"/><span className="text-[9px] text-slate-500">{project.status}</span></div><strong className="block truncate text-[12px]">{project.name}</strong><span className="mt-1 block text-[10px] text-slate-500">Updated {new Date(project.updated_at).toLocaleDateString()}</span></button>)}</div></section> : null}

        <footer className="mx-auto mt-16 flex max-w-[1080px] items-center justify-between border-t border-white/[.07] pt-5 text-[10px] text-slate-600"><span>AppForge · Built by a team of agents</span><span>Plan carefully. Build safely. Ship something real.</span></footer>
      </div>
    </main>
  );
}
