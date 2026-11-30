import { readFileSync } from 'node:fs';
import { Script } from 'node:vm';

const source = readFileSync(new URL('../lib/demo/paperflow.ts', import.meta.url), 'utf8');
const extract = (key, endMarker) => {
  const marker = `'${key}': `;
  const markerIndex = source.indexOf(marker);
  if (markerIndex < 0) throw new Error(`Missing ${key}`);
  const start = markerIndex + marker.length;
  const end = source.indexOf(endMarker, start) + 1;
  if (end <= 0) throw new Error(`Missing end marker for ${key}`);
  return JSON.parse(source.slice(start, end));
};

const html = extract('index.html', '",\n  \'styles.css\':');
const css = extract('styles.css', '",\n  \'app.js\':');
const js = extract('app.js', '",\n};');
new Script(js, { filename: 'paperflow-app.js' });

const braces = [...css].reduce((state, char) => {
  if (char === '{') state.depth += 1;
  if (char === '}') state.depth -= 1;
  if (state.depth < 0) state.invalid = true;
  return state;
}, { depth: 0, invalid: false });
if (braces.invalid || braces.depth !== 0) throw new Error('PaperFlow CSS braces are unbalanced.');
for (const required of ['paper-search', 'paper-table', 'task-board', 'experiment-list']) {
  if (!html.includes(required)) throw new Error(`PaperFlow is missing required UI element: ${required}`);
}
if (!js.includes('AppForge?.storage?.get') || !js.includes('AppForge?.storage?.set')) {
  throw new Error('PaperFlow must use the AppForge storage bridge.');
}
console.log(`PaperFlow demo checks passed (HTML ${html.length} chars, CSS ${css.length} chars, JS ${js.length} chars).`);

const migration = readFileSync(new URL('../supabase/migrations/001_initial.sql', import.meta.url), 'utf8');
const requiredTables = ['projects', 'build_runs', 'project_messages', 'run_events', 'project_versions', 'project_shares', 'app_data'];
for (const table of requiredTables) {
  if (!migration.includes(`create table public.${table}`)) throw new Error(`Migration is missing ${table}.`);
}
if ((migration.match(/enable row level security/gi) || []).length < requiredTables.length) {
  throw new Error('Every application table must enable row-level security.');
}
if (!migration.includes('commit_project_version') || !migration.includes('app_data_enforce_quota')) {
  throw new Error('Atomic version commit or database-enforced app-data quota is missing.');
}
if (!migration.includes('owners create project versions') || migration.includes('owners manage project versions') || !migration.includes('foreign key (version_id, project_id)')) {
  throw new Error('Project versions must be append-only and share links must reference a version from the same project.');
}

const previewComponent = readFileSync(new URL('../components/preview/preview-frame.tsx', import.meta.url), 'utf8');
const previewDocument = readFileSync(new URL('../lib/preview/srcdoc.ts', import.meta.url), 'utf8');
const validator = readFileSync(new URL('../lib/preview/validate.ts', import.meta.url), 'utf8');
if (!previewComponent.includes('sandbox="allow-scripts"') || previewComponent.includes('allow-same-origin')) {
  throw new Error('Preview iframe sandbox policy is too permissive or missing.');
}
if (!previewDocument.includes("connect-src 'none'") || !previewDocument.includes("default-src 'none'")) {
  throw new Error('Preview CSP must deny network access by default.');
}
for (const restricted of ['XMLHttpRequest', 'localStorage', 'eval', 'Function', 'postMessage']) {
  if (!validator.includes(restricted)) throw new Error(`Preview validator is missing restricted API rule: ${restricted}`);
}

const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
if (!packageJson.dependencies.next.startsWith('^16.') || !packageJson.dependencies.ai.startsWith('^7.')) {
  throw new Error('AppForge should use the selected current Next.js and AI SDK major versions.');
}
const aiProvider = readFileSync(new URL('../lib/ai/provider.ts', import.meta.url), 'utf8');
const proxy = readFileSync(new URL('../proxy.ts', import.meta.url), 'utf8');
if (!aiProvider.includes('generateText') || !aiProvider.includes('inputSchema: options.schema') || !aiProvider.includes('strict: true') || !aiProvider.includes("toolChoice: { type: 'tool', toolName: 'submit_result' }")) {
  throw new Error('Structured AI output must use schema-validated, strict native tool calls.');
}
if (!proxy.includes('getClaims')) throw new Error('Supabase session refresh must use verified claims in the Next.js proxy.');
console.log('AppForge security and persistence configuration checks passed.');
