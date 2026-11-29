import { z } from 'zod';
import { createEventStream } from '@/lib/http/sse';
import { errorResponse, HttpError } from '@/lib/http';
import { executeBuild, executePlanning } from '@/lib/orchestrator/executor';
import { requireProject, requireUser } from '@/lib/services/auth';
import type { ArchitectureSpec, GeneratedFiles, ProductSpec } from '@/lib/types';

export const maxDuration = 60;

const runSchema = z.object({
  message: z.string().trim().min(3).max(12000),
  mode: z.enum(['create', 'modify']).default('create'),
  idempotencyKey: z.string().min(8).max(120),
});

export async function POST(request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await params;
    const { supabase } = await requireUser();
    const project = await requireProject(supabase, projectId);
    const body = runSchema.parse(await request.json());
    const rateLimitCutoff = new Date(Date.now() - 10 * 60_000).toISOString();
    const { count: recentRuns, error: rateLimitError } = await supabase.from('build_runs').select('id', { count: 'exact', head: true }).eq('project_id', projectId).gte('created_at', rateLimitCutoff);
    if (rateLimitError) throw rateLimitError;
    if ((recentRuns ?? 0) >= 5) throw new HttpError(429, 'RUN_RATE_LIMITED', 'This project can start up to five Agent runs every ten minutes.');

    const { data: existing } = await supabase.from('build_runs').select('id,status').eq('project_id', projectId).eq('idempotency_key', body.idempotencyKey).maybeSingle();
    if (existing) throw new HttpError(409, 'DUPLICATE_REQUEST', `This request already exists (${existing.status}).`);

    let previousFiles: GeneratedFiles | null = null;
    let prd: ProductSpec | null = null;
    let architecture: ArchitectureSpec | null = null;
    let parentVersionId: string | null = null;

    if (body.mode === 'modify') {
      if (!project.current_version_id) throw new HttpError(409, 'NO_CURRENT_VERSION', 'Build the first version before requesting a modification.');
      const { data: currentVersion, error: versionError } = await supabase.from('project_versions').select('*').eq('id', project.current_version_id).single();
      if (versionError || !currentVersion) throw new HttpError(404, 'VERSION_NOT_FOUND', 'Current version could not be found.');
      previousFiles = currentVersion.files as GeneratedFiles;
      prd = currentVersion.prd as ProductSpec;
      architecture = currentVersion.architecture as ArchitectureSpec;
      parentVersionId = currentVersion.id;
      if (!prd || !architecture) throw new HttpError(409, 'PROJECT_CONTEXT_MISSING', 'This version is missing its product plan or architecture.');
    }

    const { data: run, error: runError } = await supabase.from('build_runs').insert({
      project_id: projectId,
      status: 'queued',
      current_stage: 'queued',
      user_request: body.message,
      mode: body.mode,
      idempotency_key: body.idempotencyKey,
    }).select('*').single();
    if (runError) {
      if (runError.code === '23505') throw new HttpError(409, 'RUN_ALREADY_ACTIVE', 'A build is already active for this project.');
      throw runError;
    }

    const { error: messageError } = await supabase.from('project_messages').insert({ project_id: projectId, run_id: run.id, role: 'user', content: body.message });
    if (messageError) {
      await supabase.from('build_runs').update({ status: 'failed', current_stage: 'failed', error_message: 'Could not persist the user request.' }).eq('id', run.id);
      throw messageError;
    }
    await supabase.from('projects').update({ status: 'building' }).eq('id', projectId);

    if (body.mode === 'create') {
      return createEventStream((sink) => executePlanning({ supabase, projectId, runId: run.id, userRequest: body.message, sink }));
    }

    return createEventStream((sink) => executeBuild({
      supabase, projectId, runId: run.id, userRequest: body.message,
      prd: prd!, architecture: architecture!, previousFiles, parentVersionId, sink,
    }));
  } catch (error) { return errorResponse(error); }
}
