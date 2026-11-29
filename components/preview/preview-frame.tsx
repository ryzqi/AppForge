'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPreviewDocument, type PreviewStorageMode, type SafePreviewFiles } from '@/lib/preview/srcdoc';

export type { SafePreviewFiles };

interface PreviewFrameProps {
  files: SafePreviewFiles;
  projectId: string;
  storageMode?: PreviewStorageMode;
  className?: string;
}

export function PreviewFrame({ files, projectId, storageMode = 'remote', className = '' }: PreviewFrameProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  // React's useId is stable across SSR and hydration, so the capability token that
  // tags host<->frame messages needs no extra client-only state (or effect).
  const nonce = useId();
  const [storageError, setStorageError] = useState('');

  const srcDoc = useMemo(() => createPreviewDocument(files, nonce, projectId, storageMode), [files, nonce, projectId, storageMode]);

  useEffect(() => {
    if (storageMode === 'shared') return;
    const handler = async (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      const data = event.data;
      if (!data || data.source !== 'appforge-preview' || data.nonce !== nonce || data.projectId !== projectId) return;
      if (!Number.isSafeInteger(data.id) || data.id < 1 || data.id > 1_000_000) return;
      const reply = (payload: Record<string, unknown>) => iframeRef.current?.contentWindow?.postMessage({ source: 'appforge-host', nonce, id: data.id, ...payload }, '*');
      if (!['get', 'set', 'remove'].includes(data.action) || typeof data.key !== 'string' || !/^[a-zA-Z0-9:_-]{1,80}$/.test(data.key)) {
        reply({ ok: false, error: 'Invalid storage request.' });
        return;
      }
      try {
        if (storageMode === 'local') {
          const storageKey = `appforge-demo:${data.key}`;
          if (data.action === 'get') {
            const raw = window.localStorage.getItem(storageKey);
            reply({ ok: true, value: raw ? JSON.parse(raw) : null });
          } else if (data.action === 'set') {
            const serialized = JSON.stringify(data.value ?? null);
            if (serialized.length > 16000) throw new Error('Demo storage value is too large.');
            window.localStorage.setItem(storageKey, serialized);
            reply({ ok: true, value: null });
          } else {
            window.localStorage.removeItem(storageKey);
            reply({ ok: true, value: null });
          }
          return;
        }
        const response = await fetch('/api/runtime/storage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ projectId, action: data.action, key: data.key, value: data.value }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result?.error?.message || 'Storage request failed.');
        reply({ ok: true, value: result?.data?.value ?? null });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Storage request failed.';
        setStorageError(message);
        reply({ ok: false, error: message });
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [nonce, projectId, storageMode]);

  return (
    <div className={`relative h-full w-full overflow-hidden bg-white ${className}`}>
      <iframe
        ref={iframeRef}
        title="Generated application preview"
        srcDoc={srcDoc}
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        className="h-full w-full border-0 bg-white"
      />
      {storageError ? (
        <div className="absolute bottom-3 left-3 right-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 shadow-sm">
          App storage: {storageError}
          <button className="ml-2 underline" onClick={() => setStorageError('')}>Dismiss</button>
        </div>
      ) : null}
    </div>
  );
}
