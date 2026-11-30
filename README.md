# AppForge

**AppForge turns product ideas into working web applications with a small team of AI agents.**

The MVP implements a constrained, auditable loop:

`Describe → Plan → Approve → Build → Validate → Review → Preview → Iterate → Version → Share`

Generated applications are real HTML, CSS, and vanilla JavaScript. They run in a sandboxed iframe and can persist their own data through a narrow host bridge.

## Deliverables

| Item | Link |
| --- | --- |
| Live demo | `<DEMO_URL>` |
| Source (public) | `<GITHUB_URL>` |
| Design notes, trade-offs, completion matrix, roadmap | [`docs/DEMO.md`](docs/DEMO.md) |

`<DEMO_URL>` / `<GITHUB_URL>` are filled in at submission time. The `/demo` route works without any Supabase or AI credentials, so the UI and the sandboxed app runtime can be reviewed even before a workspace is provisioned.

## Features

- Anonymous sessions; no registration form.
- Project creation and persistence (up to 20 projects per anonymous workspace, with in-app deletion).
- Basic abuse controls: up to five Agent runs per project every ten minutes.
- Structured Product Manager and Architect planning with a human approval step.
- Engineer-generated `index.html`, `styles.css`, and `app.js`.
- Deterministic HTML/CSS/JavaScript validation and one bounded repair attempt.
- QA review against the approved plan.
- Sandboxed live preview and source viewer.
- Natural-language modifications based on the current version.
- Immutable version snapshots and restore-as-new-version.
- Public share links pinned to a version: sandboxed, still interactive, revocable.
- AppForge storage bridge with per-project quotas.
- Interactive PaperFlow example at `/demo` (browser-local demo storage).

## Stack

- Next.js 16 App Router, React 19, TypeScript
- Tailwind CSS, Lucide, Framer Motion
- Vercel AI SDK 7 with an OpenAI-compatible provider
- Supabase PostgreSQL, Anonymous Auth, RLS, and a Next.js 16 `proxy.ts` session refresh
- `parse5`, `sanitize-html`, `postcss`, and `acorn` for preview validation
- Vercel deployment target

## Local setup

Requirements: Node.js 22+, npm, a Supabase project, and an OpenAI-compatible API key.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`.

### Supabase setup

1. Create a Supabase project.
2. In **Authentication → Providers**, enable **Anonymous Sign-ins**.
3. Apply `supabase/migrations/001_initial.sql` in the Supabase SQL Editor or through the Supabase CLI.
4. Copy the project URL and publishable key into `.env.local`.
5. Add the server-only Secret Key as `SUPABASE_SECRET_KEY` for public share-token lookup.

### AI provider setup

Set:

```dotenv
AI_API_KEY=your-server-side-api-key
AI_BASE_URL=https://api.openai.com/v1
AI_MODEL=gpt-4o-mini
```

`AI_BASE_URL` is optional for the default OpenAI endpoint. GPT-6 models use the Responses API for function tools, while other models use Chat Completions for compatibility with OpenAI-style gateways. A custom endpoint must support the API used by the selected model. Use a compatible model/provider if your account does not have access to the default model. Never expose `AI_API_KEY` to the browser or commit it.

Generation budgets are bounded on purpose: `AI_MAX_OUTPUT_TOKENS` (default `8000`) caps a single model reply, `AI_REQUEST_TIMEOUT_MS` (default `55000`) caps one call, and the generated-file schema caps `index.html`/`styles.css`/`app.js` at 6k/9.5k/12.5k characters. Raise the output budget and the schema limits together, or the model reply gets truncated.

### Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | Browser-safe Supabase key |
| `SUPABASE_SECRET_KEY` | Yes for public share resolution | Server-only share lookup |
| `AI_API_KEY` | Yes for generation | Server-side LLM key |
| `AI_BASE_URL` | No | OpenAI-compatible endpoint |
| `AI_MODEL` | No | Model ID; defaults to `gpt-4o-mini` |
| `NEXT_PUBLIC_APP_URL` | No | Canonical public URL used in share links |
| `APP_MAX_GENERATED_BYTES` | No | Combined generated-source limit; defaults to 60 KB |
| `AI_MAX_OUTPUT_TOKENS` | No | Per-call output budget; defaults to `8000` |
| `AI_REQUEST_TIMEOUT_MS` | No | Per-call deadline in ms; defaults to `55000` |

## Deploy to Vercel

1. Push this repository to a GitHub repository.
2. Import the repository into Vercel.
3. Add the environment variables above to Preview and Production.
4. Deploy. Apply the Supabase migration before testing project creation.
5. Set `NEXT_PUBLIC_APP_URL` to the deployed origin and redeploy.

The run API exports a bounded `maxDuration`. A serverless request is not a durable background worker: each stage is persisted, the run lease supports recovery after interruption, and users can retry a stale/failed run. For longer-running production jobs, move the orchestrator to a durable workflow/queue rather than increasing request timeouts indefinitely.

## Generated-app contract

Generated apps receive:

```js
const value = await AppForge.storage.get('key');
await AppForge.storage.set('key', value);
await AppForge.storage.remove('key');
```

Each project has a 100 KB total app-data quota; each value is limited to 16 KB. Shared previews keep the app fully interactive but route storage to an in-page session store, so a shared link never reads or writes the creator's data. The preview iframe has no same-origin access, no direct network access, and no access to host cookies or the host DOM.

## Verification

```bash
npm run verify   # typecheck + lint + test + build
```

Individual checks: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.

Manual end-to-end acceptance:

1. Open the app and create an anonymous session.
2. Describe a small app, such as a task tracker.
3. Confirm the PRD and architecture.
4. Verify that all three source files are generated and visible.
5. Verify that the preview renders and its main interactions work.
6. Ask the Engineer to add a small feature and verify a new version is committed.
7. Refresh the page and confirm the project and current version remain.
8. Restore an older version and confirm a new version is created.
9. Create a public share link and open it in a private browser window.
10. Verify that the shared version is pinned to the selected version and still responds to clicks (its data stays in that page session).
11. Delete the project from the workspace toolbar and confirm it disappears from the home list.

## Known limitations

- Generated apps are frontend-only; there is no arbitrary backend or npm package installation.
- QA is an LLM review plus deterministic parsing, not a substitute for Playwright/browser automation.
- The public demo uses browser-local storage; user-generated projects use Supabase-backed storage.
- Anonymous sessions can be lost if the browser's site data is cleared.
- The preview policy is defense-in-depth, not a claim that arbitrary hostile code is perfectly safe. Do not use this MVP to execute untrusted code in a sensitive environment.
