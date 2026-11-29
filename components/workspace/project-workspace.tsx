'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft, ArrowUp, Check, CheckCircle2, CircleAlert, Code2, Copy, FileCode2, History,
  LoaderCircle, Monitor, MoreHorizontal, PanelRight, RefreshCw, RotateCcw, Share2, Smartphone,
  Sparkles, Trash2, WandSparkles, X,
} from 'lucide-react';
import { PreviewFrame, type SafePreviewFiles } from '@/components/preview/preview-frame';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import type { ArchitectureSpec, GeneratedFiles, ProductSpec, ProjectRecord, RunEvent, RunStatus, ShareLink } from '@/lib/types';

type Version = { id: string; version_no: number; files: GeneratedFiles; change_summary: string | null; created_at: string; review?: { status?: string; summary?: string } | null };
type Run = { id: string; status: RunStatus; current_stage: string; prd: ProductSpec | null; architecture: ArchitectureSpec | null; error_message?: string | null; lease_expires_at?: string | null; retry_count?: number };
type Message = { id: string; role: string; agent_name?: string | null; content: string; created_at: string };
type ProjectDetail = { project: ProjectRecord; version: Version | null; messages: Message[]; activeRun: { id: string; status: RunStatus } | null; latestRun: { id: string; status: RunStatus } | null };

const agentMeta = [
  { key: 'product', name: 'Product Manager', role: 'Turns your idea into a clear product plan' },
  { key: 'architect', name: 'Architect', role: 'Maps pages, components, and interactions' },
  { key: 'engineer', name: 'Engineer', role: 'Builds the real application files' },
  { key: 'qa', name: 'QA Reviewer', role: 'Checks coverage and implementation risks' },
];

function formatTime(value: string) {
  return new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function eventLabel(event: RunEvent) {
  if (event.event_type === 'run.started') return 'Build started';
  if (event.event_type === 'approval.required') return 'Plan ready for approval';
  if (event.event_type === 'validation.passed') return 'Code validation passed';
  if (event.event_type === 'validation.failed') return 'Code validation found issues';
  if (event.event_type === 'version.committed') return 'Version saved';
  if (event.event_type === 'run.failed') return 'Build failed';
  if (event.event_type === 'agent.started') return `${event.agent_name || 'Agent'} started`;
  if (event.event_type === 'agent.completed') return `${event.agent_name || 'Agent'} completed`;
  return event.message || event.event_type;
}

async function ensureAnonymousSession() {
  const supabase = createSupabaseBrowserClient();
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    const { error } = await supabase.auth.signInAnonymously();
    if (error) throw error;
  }
}

export function ProjectWorkspace({ projectId, initialPrompt = '' }: { projectId: string; initialPrompt?: string }) {
  const router = useRouter();
  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [version, setVersion] = useState<Version | null>(null);
  const [previewFiles, setPreviewFiles] = useState<SafePreviewFiles | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [events, setEvents] = useState<RunEvent[]>([]);
  const [run, setRun] = useState<Run | null>(null);
  const [versions, setVersions] = useState<Array<{ id: string; version_no: number; change_summary: string | null; created_at: string }>>([]);
  const [shares, setShares] = useState<ShareLink[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [activeTab, setActiveTab] = useState<'preview' | 'code'>('preview');
  const [activeFile, setActiveFile] = useState<keyof GeneratedFiles>('index.html');
  const [message, setMessage] = useState('');
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [mobileAgentOpen, setMobileAgentOpen] = useState(false);
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [shareUrl, setShareUrl] = useState('');
  const [shareId, setShareId] = useState('');
  const [notice, setNotice] = useState('');
  const [nowMs, setNowMs] = useState(0);
  const initialStarted = useRef(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const currentStatus = run?.status || 'queued';
  const isPlanning = ['queued', 'planning', 'architecting'].includes(currentStatus);
  const isBuilding = ['generating', 'validating', 'reviewing'].includes(currentStatus);
  const isAwaitingApproval = currentStatus === 'awaiting_approval';
  const activeFiles = version?.files;
  const lastEventId = events.at(-1)?.id || 0;
  const runId = run?.id;
  const runStatus = run?.status;

  const loadProject = useCallback(async () => {
    const response = await fetch(`/api/projects/${projectId}`, { cache: 'no-store' });
    const result = await response.json();
    if (!response.ok) throw new Error(result?.error?.message || 'Project could not be loaded.');
    const detail = result.data as ProjectDetail;
    setProject(detail.project);
    setVersion(detail.version);
    setMessages(detail.messages || []);
    if (detail.version) {
      const previewResponse = await fetch(`/api/projects/${projectId}/preview`, { cache: 'no-store' });
      const previewResult = await previewResponse.json();
      if (previewResponse.ok) setPreviewFiles(previewResult.data.files);
      else setPreviewFiles(null);
    } else setPreviewFiles(null);

    const runToLoad = detail.activeRun || detail.latestRun;
    if (runToLoad) {
      const runResponse = await fetch(`/api/runs/${runToLoad.id}`, { cache: 'no-store' });
      if (runResponse.ok) setRun((await runResponse.json()).data);
      const eventResponse = await fetch(`/api/runs/${runToLoad.id}/events`, { cache: 'no-store' });
      if (eventResponse.ok) setEvents((await eventResponse.json()).data || []);
    } else {
      setRun(null); setEvents([]);
    }
    return detail;
  }, [projectId]);

  const loadVersions = useCallback(async () => {
    const response = await fetch(`/api/projects/${projectId}/versions`, { cache: 'no-store' });
    const result = await response.json();
    if (!response.ok) throw new Error(result?.error?.message || 'Version history could not be loaded.');
    setVersions(result.data || []);
  }, [projectId]);

  const loadShares = useCallback(async () => {
    const response = await fetch(`/api/projects/${projectId}/share`, { cache: 'no-store' });
    if (!response.ok) return;
    const result = await response.json();
    setShares(result.data || []);
  }, [projectId]);

  const openHistory = useCallback(() => {
    setShowHistory(true);
    void loadVersions().catch(() => undefined);
    void loadShares();
  }, [loadVersions, loadShares]);

  const consumeStream = useCallback(async (response: Response) => {
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw new Error(result?.error?.message || 'The Agent run could not be started.');
    }
    if (!response.body) throw new Error('Streaming response was unavailable.');
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const chunks = buffer.split('\n\n');
      buffer = chunks.pop() || '';
      for (const chunk of chunks) {
        const line = chunk.split('\n').find((item) => item.startsWith('data: '));
        if (!line) continue;
        try {
          const event = JSON.parse(line.slice(6));
          if (event.id) setEvents((old) => old.some((item) => item.id === event.id) ? old : [...old, event as RunEvent]);
          if (event.type === 'stream.error') setError(event.message || 'Agent run failed.');
          if (event.event_type === 'run.failed') setError(event.message || 'Agent run failed.');
        } catch { /* Ignore malformed stream fragments and continue. */ }
      }
    }
  }, []);

  const startRun = useCallback(async (text: string, mode: 'create' | 'modify') => {
    if (!text.trim() || busy) return;
    setBusy(true); setError(''); setNotice(''); setEvents([]); setRun(null);
    try {
      const response = await fetch(`/api/projects/${projectId}/runs`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text.trim(), mode, idempotencyKey: crypto.randomUUID() }),
      });
      await consumeStream(response);
      setMessage('');
      const detail = await loadProject();
      if (detail.activeRun) {
        const runResponse = await fetch(`/api/runs/${detail.activeRun.id}`);
        if (runResponse.ok) setRun((await runResponse.json()).data);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Something went wrong.');
      await loadProject().catch(() => undefined);
    } finally { setBusy(false); }
  }, [busy, consumeStream, loadProject, projectId]);

  const approvePlan = useCallback(async (approved: boolean) => {
    if (!run || busy) return;
    setBusy(true); setError('');
    try {
      const response = await fetch(`/api/runs/${run.id}/approve`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approved, feedback }),
      });
      await consumeStream(response);
      setFeedback('');
      const detail = await loadProject();
      if (detail.activeRun) {
        const runResponse = await fetch(`/api/runs/${detail.activeRun.id}`);
        if (runResponse.ok) setRun((await runResponse.json()).data);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not process the approval.');
      await loadProject().catch(() => undefined);
    } finally { setBusy(false); }
  }, [busy, consumeStream, feedback, loadProject, run]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        await ensureAnonymousSession();
        const detail = await loadProject();
        if (!cancelled && initialPrompt && !initialStarted.current && !detail.activeRun && !detail.latestRun && !detail.version) {
          initialStarted.current = true;
          void startRun(initialPrompt, 'create');
        }
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'Workspace initialization failed.');
      } finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [initialPrompt, loadProject, startRun]);

  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages, events, run?.status]);

  // The resume banner compares a server timestamp with wall-clock time, so the clock
  // lives in state instead of being read during render.
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 3_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!runId || !runStatus || !['queued', 'planning', 'architecting', 'generating', 'validating', 'reviewing'].includes(runStatus)) return;
    const poll = async () => {
      try {
        const [runResponse, eventResponse] = await Promise.all([
          fetch(`/api/runs/${runId}`, { cache: 'no-store' }),
          fetch(`/api/runs/${runId}/events?after=${lastEventId}`, { cache: 'no-store' }),
        ]);
        if (runResponse.ok) {
          const latest = (await runResponse.json()).data as Run;
          setRun(latest);
          if (['completed', 'failed', 'cancelled', 'awaiting_approval'].includes(latest.status)) await loadProject();
        }
        if (eventResponse.ok) {
          const nextEvents = (await eventResponse.json()).data as RunEvent[];
          if (nextEvents.length) setEvents((old) => [...old, ...nextEvents.filter((item) => !old.some((existing) => existing.id === item.id))]);
        }
      } catch { /* A later poll or manual refresh can recover the view. */ }
    };
    const timer = window.setInterval(() => void poll(), 2500);
    return () => window.clearInterval(timer);
  }, [runId, runStatus, lastEventId, loadProject]);

  async function retryRun() {
    if (!run || busy) return;
    setBusy(true); setError('');
    try {
      const response = await fetch(`/api/runs/${run.id}/retry`, { method: 'POST' });
      await consumeStream(response);
      await loadProject();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not retry this run.');
      await loadProject().catch(() => undefined);
    } finally { setBusy(false); }
  }

  async function copyActiveFile() {
    const content = activeFiles?.[activeFile];
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
      setNotice(`Copied ${activeFile} to the clipboard.`);
    } catch {
      setError('Clipboard access was blocked by the browser. Select the code and copy it manually.');
    }
  }

  async function deleteProject() {
    if (busy) return;
    if (!window.confirm('Delete this project, its versions, and its app data? This cannot be undone.')) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/projects/${projectId}`, { method: 'DELETE' });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result?.error?.message || 'This project could not be deleted.');
      }
      router.push('/');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'This project could not be deleted.');
      setBusy(false);
    }
  }

  async function shareProject() {
    if (!version) return;
    try {
      const response = await fetch(`/api/projects/${projectId}/share`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ versionId: version.id }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error?.message || 'Could not create share link.');
      setShareUrl(result.data.url);
      setShareId(result.data.id || '');
      await navigator.clipboard.writeText(result.data.url);
      setNotice('Share link copied to clipboard.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Share link could not be created.'); }
  }

  async function revokeShare(targetId = shareId) {
    if (!targetId) return;
    try {
      const response = await fetch(`/api/projects/${projectId}/share`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ shareId: targetId }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error?.message || 'Could not revoke share link.');
      if (targetId === shareId) { setShareUrl(''); setShareId(''); }
      await loadShares();
      setNotice('Share link revoked.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Share link could not be revoked.'); }
  }

  async function restoreVersion(versionId: string) {
    try {
      const response = await fetch(`/api/projects/${projectId}/versions/${versionId}/restore`, { method: 'POST' });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error?.message || 'Could not restore version.');
      await loadProject(); await loadVersions(); setShowHistory(false); setNotice('A new version was created from the selected snapshot.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Version restore failed.'); }
  }

  const eventList = useMemo(() => [...events].sort((a, b) => a.id - b.id), [events]);

  return (
    <main className="appforge-shell">
      <div className="workspace-layout">
        <aside className="workspace-sidebar">
          <button onClick={() => router.push('/')} className="sidebar-brand flex h-[58px] items-center gap-2 border-b border-white/[.07] px-4 text-left"><span className="brand-glyph">A</span><span className="text-[14px] font-bold tracking-tight">appforge</span></button>
          <div className="px-3 pt-5"><div className="sidebar-label mb-2 flex items-center justify-between px-2 text-[9px] font-bold uppercase tracking-[.14em] text-slate-500"><span>Workspace</span><button onClick={() => router.push('/')} className="rounded p-1 hover:bg-white/[.06]" title="New project"><Sparkles size={12}/></button></div><div className="rounded-lg border border-white/[.07] bg-white/[.025] px-3 py-2.5"><div className="project-name truncate text-[11px] font-semibold text-slate-200">{project?.name || 'Loading project…'}</div><div className="mt-1 flex items-center gap-1.5 text-[9px] text-slate-500"><span className="status-dot"/> {version ? `Version ${version.version_no}` : 'New project'}</div></div></div>
          <div className="sidebar-nav px-2 pt-5"><div className="sidebar-label px-2 pb-2 text-[9px] font-bold uppercase tracking-[.14em] text-slate-500">Build</div><button onClick={() => setActiveTab('preview')} className={`flex h-9 w-full items-center gap-3 rounded-lg px-3 text-left text-[11px] ${activeTab === 'preview' ? 'bg-violet-300/10 text-violet-100' : 'text-slate-400 hover:bg-white/[.04]'}`}><Monitor size={14}/><span>Preview</span></button><button onClick={() => setActiveTab('code')} className={`flex h-9 w-full items-center gap-3 rounded-lg px-3 text-left text-[11px] ${activeTab === 'code' ? 'bg-violet-300/10 text-violet-100' : 'text-slate-400 hover:bg-white/[.04]'}`}><Code2 size={14}/><span>Code files</span></button><button onClick={() => { setShowHistory(true); void loadVersions(); }} className="flex h-9 w-full items-center gap-3 rounded-lg px-3 text-left text-[11px] text-slate-400 hover:bg-white/[.04]"><History size={14}/><span>Version history</span></button></div>
          <div className="mt-5 px-3"><div className="sidebar-label px-2 pb-2 text-[9px] font-bold uppercase tracking-[.14em] text-slate-500">Project files</div><div className="grid gap-1">{(['index.html','styles.css','app.js'] as const).map((file) => <button key={file} onClick={() => { setActiveFile(file); setActiveTab('code'); }} className={`flex h-8 items-center gap-2 rounded-md px-3 text-left text-[10px] ${activeFile === file && activeTab === 'code' ? 'bg-white/[.06] text-slate-200' : 'text-slate-500 hover:bg-white/[.035]'}`}><FileCode2 size={12}/><span>{file}</span></button>)}</div></div>
          <div className="sidebar-footer mt-auto border-t border-white/[.07] p-3"><div className="flex items-center gap-2 rounded-lg bg-white/[.03] p-2.5"><div className="grid h-7 w-7 place-items-center rounded-full bg-violet-300/10 text-violet-200"><Sparkles size={13}/></div><div className="min-w-0"><div className="text-[10px] font-semibold text-slate-300">Your AI team</div><div className="mt-0.5 truncate text-[9px] text-slate-500">4 specialized agents</div></div></div></div>
        </aside>

        <section className="workspace-center">
          <header className="workspace-topbar"><div className="flex min-w-0 items-center gap-3"><button onClick={() => router.push('/')} className="rounded-lg p-2 text-slate-500 hover:bg-white/[.05] hover:text-slate-200"><ArrowLeft size={15}/></button><div className="min-w-0"><div className="truncate text-[12px] font-semibold text-slate-200">{project?.name || 'AppForge project'}</div><div className="mt-0.5 text-[9px] text-slate-500">{version ? `Saved version ${version.version_no}` : 'Your next idea starts here'}</div></div></div><div className="flex items-center gap-2"><button onClick={() => { setActiveTab('preview'); void loadProject(); }} className="rounded-lg p-2 text-slate-400 hover:bg-white/[.05]" title="Refresh preview"><RefreshCw size={14}/></button><button onClick={() => void deleteProject()} disabled={busy} className="hide-mobile rounded-lg p-2 text-slate-400 hover:bg-rose-300/10 hover:text-rose-200" title="Delete project"><Trash2 size={14}/></button><button onClick={openHistory} className="hide-mobile secondary-cta !px-3 !py-2"><History size={13}/> History</button><button onClick={() => void shareProject()} disabled={!version} className="primary-cta !px-3 !py-2"><Share2 size={13}/> Share</button><button onClick={() => setMobileAgentOpen(true)} className="rounded-lg p-2 text-slate-400 hover:bg-white/[.05] lg:hidden"><PanelRight size={15}/></button></div></header>

          <div className="preview-toolbar"><div className="flex items-center gap-1"><button onClick={() => setActiveTab('preview')} className={`code-tab ${activeTab === 'preview' ? 'active' : ''}`}>Preview</button><button onClick={() => setActiveTab('code')} className={`code-tab ${activeTab === 'code' ? 'active' : ''}`}>Code</button></div><div className="flex items-center gap-2"><span className="hide-mobile text-[9px] text-slate-500">{version ? `v${version.version_no}` : 'No version yet'}</span><span className="mx-1 h-4 w-px bg-white/10"/><button onClick={() => setDevice('desktop')} className={`rounded-md p-1.5 ${device === 'desktop' ? 'bg-white/[.08] text-violet-200' : 'text-slate-500 hover:text-slate-200'}`} title="Desktop preview"><Monitor size={14}/></button><button onClick={() => setDevice('mobile')} className={`rounded-md p-1.5 ${device === 'mobile' ? 'bg-white/[.08] text-violet-200' : 'text-slate-500 hover:text-slate-200'}`} title="Mobile preview"><Smartphone size={14}/></button><button onClick={() => void loadProject()} className="rounded-md p-1.5 text-slate-500 hover:text-slate-200" title="Reload"><RefreshCw size={13}/></button></div></div>

          <div className="preview-stage">
            {loading ? <div className="grid h-full place-items-center text-[12px] text-slate-500"><LoaderCircle size={18} className="mb-2 animate-spin"/>Loading workspace…</div> : activeTab === 'preview' ? (
              previewFiles ? <div className={`preview-window mx-auto ${device === 'mobile' ? 'max-w-[390px]' : 'w-full'}`}><PreviewFrame files={previewFiles} projectId={projectId}/></div> : <div className="grid h-full place-items-center"><div className="max-w-[360px] text-center"><div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl border border-violet-300/15 bg-violet-300/[.08] text-violet-200"><WandSparkles size={24}/></div><h2 className="text-[16px] font-semibold">Your canvas is ready</h2><p className="mt-2 text-[11px] leading-6 text-slate-500">Describe what you want to build. Your AI team will plan the product, generate the code, and bring the first version to life here.</p>{busy ? <div className="mt-5 inline-flex items-center gap-2 text-[10px] text-violet-200"><LoaderCircle size={13} className="animate-spin"/> Your team is working…</div> : null}</div></div>
            ) : (
              <div className="preview-window flex flex-col bg-[#0b1018]"><div className="flex h-10 items-center gap-1 border-b border-white/[.07] px-3">{(['index.html','styles.css','app.js'] as const).map((file) => <button key={file} onClick={() => setActiveFile(file)} className={`code-tab !py-2 ${activeFile === file ? 'active' : ''}`}>{file}</button>)}{activeFiles ? <button onClick={() => void copyActiveFile()} className="ml-auto rounded-md p-1.5 text-slate-500 hover:bg-white/[.06] hover:text-slate-200" title={`Copy ${activeFile}`}><Copy size={12}/></button> : null}</div><pre className="code-view"><code>{activeFiles?.[activeFile] || '// Your generated code will appear here.'}</code></pre></div>
            )}
          </div>
          {notice ? <div className="mx-4 mb-3 flex items-center justify-between rounded-lg border border-emerald-300/15 bg-emerald-300/[.06] px-3 py-2 text-[10px] text-emerald-200"><span className="min-w-0 truncate">{notice}{shareUrl ? ` ${shareUrl}` : ''}</span><div className="flex shrink-0 items-center gap-2">{shareId ? <button onClick={() => void revokeShare()} className="underline">Revoke</button> : null}<button onClick={() => setNotice('')}><X size={12}/></button></div></div> : null}
        </section>

        <aside className={`workspace-agent ${mobileAgentOpen ? 'mobile-open' : ''}`}>
          <div className="flex h-[58px] flex-shrink-0 items-center justify-between border-b border-white/[.07] px-4"><div className="flex items-center gap-2"><div className="grid h-7 w-7 place-items-center rounded-lg bg-violet-300/10 text-violet-200"><Sparkles size={14}/></div><div><div className="text-[11px] font-semibold">Agent workspace</div><div className="mt-0.5 text-[9px] text-slate-500">Your team is ready to build</div></div></div><button onClick={() => setMobileAgentOpen(false)} className="rounded p-1 text-slate-500 hover:bg-white/[.06] lg:hidden"><X size={15}/></button><button className="rounded p-1 text-slate-500 hover:bg-white/[.06]" title="More options"><MoreHorizontal size={16}/></button></div>
          <div className="agent-scroll px-4 py-4">
            <div className="mb-5"><div className="panel-label mb-3">Your agent team</div><div className="grid grid-cols-2 gap-2">{agentMeta.map((agent) => <div key={agent.key} className="rounded-lg border border-white/[.07] bg-white/[.025] p-2.5"><div className="mb-1 flex items-center justify-between"><span className="text-[10px] font-semibold text-slate-200">{agent.name}</span><span className={`h-1.5 w-1.5 rounded-full ${(() => { const last = eventList.filter((item) => item.agent_name === agent.key && (item.event_type === 'agent.started' || item.event_type === 'agent.completed')).at(-1); return last?.event_type === 'agent.completed' ? 'bg-emerald-300' : last?.event_type === 'agent.started' && run?.status === 'failed' ? 'bg-rose-300' : last?.event_type === 'agent.started' ? 'animate-pulse bg-violet-300' : 'bg-slate-600'; })()}`}/></div><p className="text-[9px] leading-4 text-slate-500">{agent.role}</p></div>)}</div></div>

            {isAwaitingApproval && run?.prd && run.architecture ? <div className="plan-card mb-5 animate-rise"><div className="mb-2 flex items-center justify-between"><span className="text-[10px] font-bold text-violet-100">Review your build plan</span><span className="rounded-full bg-violet-300/10 px-2 py-1 text-[8px] font-semibold text-violet-200">Approval needed</span></div><h3 className="text-[14px] font-semibold">{run.prd.appName}</h3><p className="mt-1 text-[10px] leading-5 text-slate-400">{run.prd.tagline}</p><div className="mt-3"><div className="mb-1.5 text-[9px] font-bold uppercase tracking-wider text-slate-500">Core features</div><ul className="plan-list">{run.prd.features.slice(0,6).map((feature) => <li key={feature.name}>{feature.name}</li>)}</ul></div><div className="mt-3"><div className="mb-1.5 text-[9px] font-bold uppercase tracking-wider text-slate-500">Pages</div><div className="flex flex-wrap gap-1.5">{run.architecture.pages.map((page) => <span key={page.name} className="rounded-md border border-white/[.08] bg-white/[.03] px-2 py-1 text-[9px] text-slate-300">{page.navigationLabel}</span>)}</div></div><textarea value={feedback} onChange={(event) => setFeedback(event.target.value)} placeholder="Optional: tell your team what to adjust…" className="field mt-3 min-h-[55px] resize-y !p-2.5 text-[10px]"/><div className="mt-3 grid grid-cols-2 gap-2"><button onClick={() => void approvePlan(false)} disabled={busy || !feedback.trim()} className="secondary-cta !py-2 !text-[10px]">Request changes</button><button onClick={() => void approvePlan(true)} disabled={busy} className="primary-cta !py-2 !text-[10px]">{busy ? <LoaderCircle size={12} className="animate-spin"/> : <Check size={12}/>} Approve & build</button></div></div> : null}

            {eventList.length > 0 ? <div className="mb-5"><div className="mb-2 flex items-center justify-between"><div className="panel-label">Build activity</div><span className="text-[9px] text-slate-600">{eventList.length} events</span></div><div>{eventList.slice(-12).map((event) => <div key={event.id} className="event-row"><div className={`event-icon ${event.event_type === 'run.failed' || event.event_type === 'validation.failed' ? 'error' : event.event_type === 'version.committed' || event.event_type === 'validation.passed' ? 'success' : ''}`}>{event.event_type === 'run.failed' ? <CircleAlert size={12}/> : event.event_type === 'version.committed' || event.event_type === 'validation.passed' ? <CheckCircle2 size={12}/> : <Sparkles size={12}/>}</div><div className="min-w-0 flex-1"><div className="flex items-center justify-between gap-2"><span className="text-[10px] font-semibold text-slate-300">{eventLabel(event)}</span><span className="shrink-0 text-[8px] text-slate-600">{formatTime(event.created_at)}</span></div>{event.message && event.message !== eventLabel(event) ? <p className="mt-1 text-[9px] leading-4 text-slate-500">{event.message}</p> : null}</div></div>)}</div></div> : null}

            {messages.length > 0 ? <div className="mb-4"><div className="mb-2 panel-label">Conversation</div><div className="grid gap-3">{messages.slice(-12).map((item) => <div key={item.id} className="animate-rise"><div className="mb-1 flex items-center gap-2 text-[9px] text-slate-500"><span className="font-semibold text-slate-300">{item.role === 'user' ? 'You' : item.agent_name || 'AppForge'}</span><span>{formatTime(item.created_at)}</span></div><p className="whitespace-pre-wrap text-[10px] leading-5 text-slate-400">{item.content}</p></div>)}</div></div> : null}
            {run?.status === 'failed' ? <div className="mb-4 rounded-lg border border-rose-300/15 bg-rose-300/[.06] p-3"><div className="flex items-center gap-2 text-[10px] font-semibold text-rose-200"><CircleAlert size={13}/> Build failed</div><p className="mt-1 text-[10px] leading-5 text-rose-100/70">{run.error_message || error || 'The run could not be completed.'}</p>{(run.retry_count ?? 0) < 2 ? <button onClick={() => void retryRun()} disabled={busy} className="secondary-cta mt-3 !px-3 !py-2 !text-[9px]"><RotateCcw size={11}/> Retry from saved context</button> : <p className="mt-3 text-[9px] text-rose-100/60">Retry limit reached. Start a new request instead.</p>}</div> : null}
            {run && ['queued', 'planning', 'architecting', 'generating', 'validating', 'reviewing'].includes(run.status) && !busy && (!run.lease_expires_at || new Date(run.lease_expires_at).getTime() < nowMs) && (run.retry_count ?? 0) < 2 ? <div className="mb-4 rounded-lg border border-amber-300/15 bg-amber-300/[.06] p-3"><div className="text-[10px] font-semibold text-amber-100">Execution connection was interrupted</div><p className="mt-1 text-[9px] leading-4 text-amber-100/65">The saved run can be resumed from its last durable plan.</p><button onClick={() => void retryRun()} className="secondary-cta mt-3 !px-3 !py-2 !text-[9px]"><RotateCcw size={11}/> Resume run</button></div> : null}
            {error ? <div className="mb-4 rounded-lg border border-rose-300/15 bg-rose-300/[.06] p-3 text-[10px] leading-5 text-rose-200">{error}</div> : null}
            <div ref={messagesEndRef}/>
          </div>
          <div className="flex-shrink-0 border-t border-white/[.07] p-3"><div className="agent-input"><textarea value={message} onChange={(event) => setMessage(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void startRun(message, version ? 'modify' : 'create'); } }} placeholder={version ? 'Ask your Engineer to make a change…' : 'Describe the app you want to build…'} disabled={busy || isAwaitingApproval}/><div className="flex items-center justify-between"><span className="text-[9px] text-slate-600">Enter to send · Shift + Enter for new line</span><button onClick={() => void startRun(message, version ? 'modify' : 'create')} disabled={busy || !message.trim() || isAwaitingApproval} className="grid h-7 w-7 place-items-center rounded-lg bg-violet-300 text-[#171322] transition hover:bg-violet-200 disabled:opacity-40"><ArrowUp size={14}/></button></div></div><div className="mt-2 flex items-center justify-between px-1"><span className="flex items-center gap-1.5 text-[9px] text-slate-600"><span className={`status-dot ${busy ? 'busy' : ''}`}/>{busy || isPlanning || isBuilding ? 'Agents are working' : isAwaitingApproval ? 'Waiting for your approval' : 'Ready when you are'}</span><span className="text-[9px] text-slate-600">HTML · CSS · JS</span></div></div>
        </aside>
      </div>

      {showHistory ? <div className="fixed inset-0 z-40 flex justify-end bg-black/55" onClick={() => setShowHistory(false)}><div className="h-full w-full max-w-[390px] border-l border-white/10 bg-[#111722] p-5 shadow-2xl" onClick={(event) => event.stopPropagation()}><div className="mb-5 flex items-center justify-between"><div><div className="text-[13px] font-semibold">Version history</div><p className="mt-1 text-[10px] text-slate-500">Restore creates a new version; history stays intact.</p></div><button onClick={() => setShowHistory(false)} className="rounded-lg p-2 text-slate-500 hover:bg-white/[.06]"><X size={15}/></button></div><div className="grid gap-2">{versions.map((item) => <div key={item.id} className="rounded-xl border border-white/[.08] bg-white/[.025] p-3"><div className="flex items-center justify-between"><strong className="text-[11px]">Version {item.version_no}</strong><span className="text-[9px] text-slate-600">{new Date(item.created_at).toLocaleString()}</span></div><p className="mt-2 text-[10px] leading-5 text-slate-400">{item.change_summary || 'Application snapshot'}</p>{item.id !== version?.id ? <button onClick={() => void restoreVersion(item.id)} className="secondary-cta mt-3 !px-3 !py-2 !text-[9px]"><RotateCcw size={11}/> Restore this version</button> : <span className="mt-3 inline-flex items-center gap-1 text-[9px] text-emerald-200"><CheckCircle2 size={11}/> Current version</span>}</div>)}{versions.length === 0 ? <p className="py-10 text-center text-[11px] text-slate-500">No saved versions yet.</p> : null}</div><div className="mt-6"><div className="panel-label mb-2">Share links</div>{shares.length === 0 ? <p className="text-[10px] leading-5 text-slate-500">No links yet. Use <span className="text-slate-300">Share</span> in the toolbar — the URL is shown once at creation.</p> : <div className="grid gap-2">{shares.map((item) => <div key={item.id} className="flex items-center justify-between gap-3 rounded-lg border border-white/[.07] bg-white/[.02] px-3 py-2"><div className="min-w-0"><div className="text-[10px] text-slate-300">v{versions.find((entry) => entry.id === item.version_id)?.version_no ?? '—'} · {new Date(item.created_at).toLocaleDateString()}</div><div className="mt-0.5 text-[9px] text-slate-600">{item.revoked_at ? 'Revoked' : 'Active · URL is not stored, so it cannot be shown again'}</div></div>{item.revoked_at ? null : <button onClick={() => void revokeShare(item.id)} className="shrink-0 text-[9px] text-rose-200 underline">Revoke</button>}</div>)}</div>}</div></div></div> : null}
    </main>
  );
}
