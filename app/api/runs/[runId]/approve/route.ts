import { z } from 'zod';
import { createEventStream } from '@/lib/http/sse';
import { errorResponse, HttpError } from '@/lib/http';
import { executeBuild, executePlanning } from '@/lib/orchestrator/executor';
import { requireUser } from '@/lib/services/auth';
import type { ArchitectureSpec, ProductSpec } from '@/lib/types';

export const maxDuration = 60;
const approvalSchema = z.object({ approved: z.boolean(), feedback: z.string().max(4000).optional().default('') });

export async function POST(request: Request, { params }: { params: Promise<{ runId: string }> }) {
  try {
    const { runId } = await params;
    const { supabase } = await requireUser();
    const body = approvalSchema.parse(await request.json());
    const { data: run, error } = await supabase.from('build_runs').select('*').eq('id', runId).single();
    if (error || !run) throw new HttpError(404, 'RUN_NOT_FOUND', 'Build run not found.');
    if (run.status !== 'awaiting_approval') throw new HttpError(409, 'RUN_NOT_AWAITING_APPROVAL', 'This build is not waiting for approval.');

    if (!body.approved) {
      if (!body.feedback.trim()) throw new HttpError(400, 'FEEDBACK_REQUIRED', 'Add feedback so the plan can be revised.');
      const { error: feedbackError } = await supabase.from('project_messages').insert({ project_id: run.project_id, run_id: runId, role: 'user', content: `Plan feedback: ${body.feedback}` });
      if (feedbackError) throw feedbackError;
      return createEventStream((sink) => executePlanning({
        supabase, projectId: run.project_id, runId, userRequest: run.user_request, feedback: body.feedback, sink,
      }));
    }

    const prd = run.prd as ProductSpec | null;
    const architecture = run.architecture as ArchitectureSpec | null;
    if (!prd || !architecture) throw new HttpError(409, 'PLAN_MISSING', 'The product plan is incomplete. Retry planning.');
    const { error: approvalMessageError } = await supabase.from('project_messages').insert({
      project_id: run.project_id, run_id: runId, role: 'user', content: 'Approved the product plan and architecture.',
    });
    if (approvalMessageError) throw approvalMessageError;
    return createEventStream((sink) => executeBuild({
      supabase, projectId: run.project_id, runId, userRequest: run.user_request,
      prd, architecture, sink,
    }));
  } catch (error) { return errorResponse(error); }
}
