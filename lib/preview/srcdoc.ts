export interface SafePreviewFiles {
  html: string;
  css: string;
  js: string;
}

/**
 * remote: read/write through the host app's Supabase-backed storage API.
 * local:  demo mode — the host mirrors values into window.localStorage.
 * shared: public share link — the generated app runs in an opaque origin, so it
 *         keeps working with an in-frame in-memory store for this page session.
 */
export type PreviewStorageMode = 'remote' | 'local' | 'shared';

export function createPreviewDocument(files: SafePreviewFiles, nonce: string, projectId: string, storageMode: PreviewStorageMode = 'remote') {
  const bridge = `(() => {
    const nonce = ${JSON.stringify(nonce)};
    const projectId = ${JSON.stringify(projectId)};
    const storageMode = ${JSON.stringify(storageMode)};
    const MAX_VALUE_BYTES = 16000;

    const assertValue = (value) => {
      let serialized;
      try { serialized = JSON.stringify(value === undefined ? null : value); }
      catch (error) { throw new Error('Storage values must be JSON serializable.'); }
      if (serialized.length > MAX_VALUE_BYTES) throw new Error('Storage value exceeds the 16 KB limit.');
      return serialized;
    };

    if (storageMode === 'shared') {
      const memory = new Map();
      Object.defineProperty(window, 'AppForge', {
        configurable: false, writable: false,
        value: Object.freeze({
          storage: Object.freeze({
            get: (key) => Promise.resolve(memory.has(String(key)) ? memory.get(String(key)) : null),
            set: (key, value) => { assertValue(value); memory.set(String(key), value === undefined ? null : value); return Promise.resolve(); },
            remove: (key) => { memory.delete(String(key)); return Promise.resolve(); }
          })
        })
      });
      return;
    }

    let nextId = 0;
    const pending = new Map();
    window.addEventListener('message', (event) => {
      if (event.source !== window.parent) return;
      const data = event.data;
      if (!data || data.source !== 'appforge-host' || data.nonce !== nonce) return;
      const item = pending.get(data.id);
      if (!item) return;
      pending.delete(data.id);
      if (data.ok) item.resolve(data.value);
      else item.reject(new Error(data.error || 'Storage request failed'));
    });
    const request = (action, key, value) => new Promise((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve, reject });
      window.parent.postMessage({ source: 'appforge-preview', nonce, projectId, id, action, key, value }, '*');
    });
    Object.defineProperty(window, 'AppForge', {
      configurable: false,
      writable: false,
      value: Object.freeze({
        storage: Object.freeze({
          get: (key) => request('get', key),
          set: (key, value) => { assertValue(value); return request('set', key, value === undefined ? null : value); },
          remove: (key) => request('remove', key)
        })
      })
    });
  })();`;
  const safeJs = files.js.replace(/<\/script/gi, '<\\/script');
  const safeCss = files.css.replace(/<\/style/gi, '<\\/style');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; object-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'">
<style>${safeCss}</style>
</head>
<body>
${files.html}
<script>${bridge}</script>
<script>${safeJs}</script>
</body>
</html>`;
}