# Implementation Status

Current state of the workspace, kept honest so nobody mistakes "written" for "verified".

## Verified in this workspace

Run date: 2026-11-29, Node 26.8.1 / npm 12.2.0, dependencies installed locally in this directory.

| Check | Command | Result |
| --- | --- | --- |
| Types | `npm run typecheck` (`tsc --noEmit`) | passed, 0 errors |
| Lint | `npm run lint` (`eslint .`) | passed, 0 errors / 0 warnings |
| Static tests | `npm test` (`node scripts/check-demo.mjs`) | passed (PaperFlow syntax/CSS/HTML, security + persistence checks) |
| Production build | `npm run build` (`next build`) | passed; landing, `/demo`, `/s/[token]`, `/workspace/[projectId]` and all API routes emitted |
| Dev smoke | `npx next dev` | `/` and `/demo` render 200; API returns `503 CONFIGURATION_REQUIRED` without Supabase env |
| Sanitizer behaviour | ad-hoc Node runs against `lib/preview/validate.ts` | inline SVG, inline layout `style`, wrapper elements preserved; `onclick`, `url(...)`, `<script>` removed with warnings |

## Implemented in source

- Next.js 16 App Router application shell, responsive landing page, error boundary, 404 page, loading shell.
- Anonymous Supabase session initialization and owner-scoped project APIs (create/list/delete).
- Product Manager, Architect, Engineer, and QA agents with Zod output contracts and a token/latency budget shared with the schema limits.
- Durable run records, append-only run events, bounded retries, idempotency keys, and execution leases.
- Human approval/revision step between planning and code generation.
- HTML/CSS/JavaScript generation, deterministic parsing/sanitization (with fidelity warnings), and bounded QA repair.
- Sandboxed preview iframe with restrictive CSP and a nonce-bound storage bridge; shared previews keep the app interactive with a session-local store.
- Immutable version snapshots, restore-as-new-version, public share links (hashed tokens) and revocation.
- PaperFlow interactive example at `/demo` with browser-local persistence, plus in-app source copy.
- Supabase schema, RLS policies, atomic version commit function, and database-enforced app-data quotas.
- CI workflow (`.github/workflows/ci.yml`) running typecheck, lint, tests, and build.

## Not verified yet

- Supabase migration has not been applied to a live project; RLS and anonymous auth have not been exercised against live credentials.
- Live LLM generation, SSE behaviour on Vercel, and browser-level interaction tests have not been executed.
- No public deployment exists yet (no Vercel project connected), so there is no Demo URL in this workspace.

## Required to finish public delivery

1. Create a Supabase project, enable Anonymous Sign-ins, apply `supabase/migrations/001_initial.sql`.
2. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `AI_API_KEY` in Vercel.
3. Deploy, set `NEXT_PUBLIC_APP_URL` to the deployed origin, then run the acceptance checklist in `README.md`.
4. Push the repository to a public GitHub remote and record both URLs in `README.md` → Deliverables and `docs/DEMO.md`.
