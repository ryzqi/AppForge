import { createEventStream } from '@/lib/http/sse';
import { errorResponse, HttpError } from '@/lib/http';
import { executeBuild, executePlanning } from '@/lib/orchestrator/executor';
import { requireUser } from '@/lib/services/auth';
import type { ArchitectureSpec, GeneratedFiles, ProductSpec } from '@/lib/types';

export const maxDuration = 60;

export async function POST(_request: Request, { params }: { params: Promise<{ runId: string }> }) {
  try {
    const { runId } = await params;
    const { supabase } = await requireUser();
    const { data: run, error } = await supabase.from('build_runs').select('*').eq('id', runId).single();
    if (error || !run) throw new HttpError(404, 'RUN_NOT_FOUND', 'Build run not found.');
    if (run.status === 'awaiting_approval') throw new HttpError(409, 'APPROVAL_REQUIRED', 'Review and approve the plan before building.');
    if (['completed', 'cancelled'].includes(run.status)) throw new HttpError(409, 'RUN_NOT_RETRYABLE', 'This run has already finished. Start a new modification instead.');
    if (run.lease_expires_at && new Date(run.lease_expires_at).getTime() > Date.now()) {
      throw new HttpError(409, 'RUN_STILL_ACTIVE', 'This run still has an active execution lease. Wait a moment and refresh.');
    }
    if ((run.retry_count ?? 0) >= 2) throw new HttpError(409, 'RETRY_LIMIT_REACHED', 'This run has reached its retry limit. Start a new request instead.');

    const { data: project, error: projectError } = await supabase.from('projects').select('current_version_id').eq('id', run.project_id).single();
    if (projectError || !project) throw new HttpError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
    const { error: updateError } = await supabase.from('build_runs').update({ status: 'queued', current_stage: 'queued', retry_count: (run.retry_count ?? 0) + 1, error_message: null }).eq('id', runId);
    if (updateError) throw updateError;

    if (run.prd && run.architecture) {
      let previousFiles = run.candidate_files as GeneratedFiles | null;
      let parentVersionId = project.current_version_id as string | null;
      if (project.current_version_id) {
        const { data: currentVersion } = await supabase.from('project_versions').select('files,id').eq('id', project.current_version_id).single();
        if (currentVersion) {
          previousFiles = currentVersion.files as GeneratedFiles;
          parentVersionId = currentVersion.id;
        }
      }
      return createEventStream((sink) => executeBuild({
        supabase, projectId: run.project_id, runId, userRequest: run.user_request,
        prd: run.prd as ProductSpec, architecture: run.architecture as ArchitectureSpec,
        previousFiles, parentVersionId, sink,
      }));
    }

    return createEventStream((sink) => executePlanning({
      supabase, projectId: run.project_id, runId, userRequest: run.user_request, sink,
    }));
  } catch (error) { return errorResponse(error); }
}
