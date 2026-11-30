import type { SupabaseClient } from '@supabase/supabase-js';
import { APICallError, NoObjectGeneratedError, ToolChoiceViolationError } from 'ai';
import { runArchitectAgent, runEngineerAgent, runProductAgent, runQAAgent } from '@/lib/agents';
import { AIConfigurationError, AITimeoutError } from '@/lib/ai/provider';
import { appendRunEvent, updateRun } from '@/lib/services/events';
import { commitVersion } from '@/lib/services/versions';
import { validateAndSanitize } from '@/lib/preview/validate';
import type { ArchitectureSpec, GeneratedFiles, ProductSpec, ReviewResult, RunEvent } from '@/lib/types';

export type EventSink = (event: RunEvent) => void;

function publicFailureMessage(error: unknown) {
  if (error instanceof AIConfigurationError) return error.message;
  if (error instanceof AITimeoutError) return `${error.message} Nothing was overwritten; use Resume to continue.`;
  // Provider errors can echo keys, endpoints, or org ids, so map them to fixed copy.
  if (APICallError.isInstance(error)) {
    if (error.statusCode === 429) return 'The AI provider is rate limited right now. Wait a moment and resume the run.';
    if (error.statusCode === 401 || error.statusCode === 403) return 'The AI provider rejected the configured credentials. Check AI_API_KEY and AI_BASE_URL.';
    if (error.statusCode && error.statusCode >= 500) return 'The AI provider returned a transient server error. Resume the run to retry.';
    return 'The AI provider rejected the request. Resume the run; if it repeats, verify AI_MODEL and AI_BASE_URL.';
  }
  if (NoObjectGeneratedError.isInstance(error) || ToolChoiceViolationError.isInstance(error)) {
    if (error.finishReason === 'length') return 'The model reply reached its output limit. Resume the run to retry, or request a smaller build.';
    if (error.finishReason === 'content-filter') return 'The AI provider declined to generate this content. Revise the request and start a new run.';
    return 'The model reply did not match the required JSON format or field limits. Resume the run to retry.';
  }
  const message = error instanceof Error ? error.message : 'The run failed unexpectedly.';
  return message.slice(0, 400);
}

async function emit(
  supabase: SupabaseClient,
  runId: string,
  sink: EventSink,
  event: { type: string; stage?: string; agent?: string; message?: string; payload?: Record<string, unknown> },
) {
  const saved = await appendRunEvent(supabase, runId, event);
  sink(saved as RunEvent);
  return saved;
}

async function saveAgentMessage(supabase: SupabaseClient, projectId: string, runId: string, agent: string, content: string) {
  const { error } = await supabase.from('project_messages').insert({
    project_id: projectId,
    run_id: runId,
    role: 'agent',
    agent_name: agent,
    content,
  });
  if (error) throw error;
}

export async function executePlanning(input: {
  supabase: SupabaseClient;
  projectId: string;
  runId: string;
  userRequest: string;
  sink: EventSink;
  feedback?: string;
}) {
  const { supabase, projectId, runId, userRequest, sink, feedback } = input;
  try {
    await updateRun(supabase, runId, { status: 'planning', current_stage: 'planning', lease_expires_at: new Date(Date.now() + 90_000).toISOString() });
    await emit(supabase, runId, sink, { type: 'run.started', stage: 'planning', message: 'Product planning started.' });
    await emit(supabase, runId, sink, { type: 'agent.started', stage: 'planning', agent: 'product', message: 'Product Manager is shaping the product requirements.' });

    const prd = await runProductAgent(userRequest, feedback);
    await supabase.from('projects').update({ name: prd.appName, description: prd.problem }).eq('id', projectId);
    await updateRun(supabase, runId, { prd, status: 'architecting', current_stage: 'architecting' });
    await saveAgentMessage(supabase, projectId, runId, 'Product Manager', `Product plan ready: ${prd.appName}. ${prd.features.length} features across ${prd.pages.length} pages.`);
    await emit(supabase, runId, sink, {
      type: 'agent.completed', stage: 'planning', agent: 'product',
      message: `Product plan created for ${prd.appName}.`,
      payload: { artifact: 'prd', appName: prd.appName, featureCount: prd.features.length, pageCount: prd.pages.length },
    });

    await emit(supabase, runId, sink, { type: 'agent.started', stage: 'architecting', agent: 'architect', message: 'Architect is mapping the pages, components, and interactions.' });
    const architecture = await runArchitectAgent(prd);
    await updateRun(supabase, runId, {
      architecture,
      status: 'awaiting_approval',
      current_stage: 'awaiting_approval',
      lease_expires_at: null,
    });
    await saveAgentMessage(supabase, projectId, runId, 'Architect', `Architecture ready: ${architecture.pages.length} pages and ${architecture.components.length} components.`);
    await emit(supabase, runId, sink, { type: 'agent.completed', stage: 'architecting', agent: 'architect', message: 'Architecture is ready for review.' });
    await emit(supabase, runId, sink, {
      type: 'approval.required', stage: 'awaiting_approval', agent: 'architect',
      message: 'The product plan and architecture are ready for your review.',
      payload: { artifact: 'architecture', pageCount: architecture.pages.length, componentCount: architecture.components.length },
    });
    return { prd, architecture };
  } catch (error) {
    await updateRun(supabase, runId, {
      status: 'failed', current_stage: 'failed', lease_expires_at: null,
      error_message: publicFailureMessage(error),
    }).catch(() => undefined);
    const { data: project } = await supabase.from('projects').select('current_version_id').eq('id', projectId).maybeSingle();
    await supabase.from('projects').update({ status: project?.current_version_id ? 'ready' : 'failed' }).eq('id', projectId);
    await emit(supabase, runId, sink, {
      type: 'run.failed', stage: 'planning', message: publicFailureMessage(error),
      payload: { code: error instanceof AIConfigurationError ? 'AI_CONFIGURATION_REQUIRED' : 'PLANNING_FAILED' },
    }).catch(() => undefined);
    throw error;
  }
}

export async function executeBuild(input: {
  supabase: SupabaseClient;
  projectId: string;
  runId: string;
  userRequest: string;
  prd: ProductSpec;
  architecture: ArchitectureSpec;
  previousFiles?: GeneratedFiles | null;
  parentVersionId?: string | null;
  sink: EventSink;
}) {
  const { supabase, projectId, runId, userRequest, prd, architecture, previousFiles, parentVersionId, sink } = input;
  try {
    await updateRun(supabase, runId, { status: 'generating', current_stage: 'generating', lease_expires_at: new Date(Date.now() + 90_000).toISOString() });
    await emit(supabase, runId, sink, {
      type: 'agent.started', stage: 'generating', agent: 'engineer',
      message: previousFiles ? 'Engineer is updating the current application.' : 'Engineer is creating the application files.',
    });

    let generated = await runEngineerAgent({ request: userRequest, prd, architecture, previousFiles });
    let files = generated.files as GeneratedFiles;
    await updateRun(supabase, runId, { candidate_files: files, status: 'validating', current_stage: 'validating' });
    await emit(supabase, runId, sink, { type: 'agent.completed', stage: 'generating', agent: 'engineer', message: generated.changeSummary, payload: { files: ['index.html', 'styles.css', 'app.js'] } });

    let validation = validateAndSanitize(files);
    await updateRun(supabase, runId, { validation, status: 'validating', current_stage: 'validating' });
    await emit(supabase, runId, sink, {
      type: validation.valid ? 'validation.passed' : 'validation.failed',
      stage: 'validating', agent: 'validator',
      message: validation.valid ? 'HTML, CSS and JavaScript checks passed.' : `${validation.errors.length} deterministic validation issue(s) found.`,
      payload: { errors: validation.errors, warnings: validation.warnings },
    });

    if (!validation.valid) {
      await emit(supabase, runId, sink, { type: 'agent.started', stage: 'generating', agent: 'engineer', message: 'Engineer is repairing deterministic validation issues.' });
      generated = await runEngineerAgent({
        request: userRequest, prd, architecture, previousFiles: files,
        repairNotes: validation.errors.map((item) => `${item.file}: ${item.message}`),
      });
      files = generated.files as GeneratedFiles;
      await updateRun(supabase, runId, { candidate_files: files, repair_count: 1 });
      await emit(supabase, runId, sink, { type: 'agent.completed', stage: 'generating', agent: 'engineer', message: generated.changeSummary });
      validation = validateAndSanitize(files);
      await updateRun(supabase, runId, { validation });
      await emit(supabase, runId, sink, {
        type: validation.valid ? 'validation.passed' : 'validation.failed', stage: 'validating', agent: 'validator',
        message: validation.valid ? 'Validation passed after one repair attempt.' : 'Validation still has blocking issues after one repair attempt.',
        payload: { errors: validation.errors, warnings: validation.warnings },
      });
    }

    if (!validation.valid) throw new Error(`Code validation failed: ${validation.errors.map((item) => item.message).join('; ')}`);

    await updateRun(supabase, runId, { status: 'reviewing', current_stage: 'reviewing' });
    await emit(supabase, runId, sink, { type: 'agent.started', stage: 'reviewing', agent: 'qa', message: 'QA is reviewing feature coverage and interaction completeness.' });
    let review: ReviewResult = await runQAAgent({ prd, architecture, files, validation });
    const blockingIssues = review.issues.filter((item) => item.severity === 'critical' || item.severity === 'major');

    if (review.status === 'needs_fix' && blockingIssues.length > 0 && Number((await getRetryCount(supabase, runId))) < 1) {
      await emit(supabase, runId, sink, { type: 'agent.started', stage: 'generating', agent: 'engineer', message: 'Engineer is addressing QA review findings.' });
      const repairNotes = blockingIssues.map((item) => `${item.file}: ${item.description}. Suggested fix: ${item.suggestedFix}`);
      generated = await runEngineerAgent({ request: userRequest, prd, architecture, previousFiles: files, repairNotes });
      files = generated.files as GeneratedFiles;
      validation = validateAndSanitize(files);
      await updateRun(supabase, runId, { candidate_files: files, validation, repair_count: 1 });
      await emit(supabase, runId, sink, { type: 'agent.completed', stage: 'generating', agent: 'engineer', message: generated.changeSummary });
      if (!validation.valid) throw new Error(`Repair output failed validation: ${validation.errors.map((item) => item.message).join('; ')}`);
      review = await runQAAgent({ prd, architecture, files, validation });
    }

    const remainingBlockingIssue = review.issues.find((item) => item.severity === 'critical' || item.severity === 'major');
    if (remainingBlockingIssue) {
      throw new Error(`QA found an unresolved ${remainingBlockingIssue.severity} issue: ${remainingBlockingIssue.description}`);
    }

    await updateRun(supabase, runId, { review, candidate_files: files, validation });
    await emit(supabase, runId, sink, {
      type: 'agent.completed', stage: 'reviewing', agent: 'qa',
      message: review.summary,
      payload: { status: review.status, issueCount: review.issues.length, passedCriteria: review.passedCriteria.length },
    });

    const versionId = await commitVersion({
      supabase, projectId, runId, files, prd, architecture, review,
      changeSummary: generated.changeSummary,
      parentVersionId: parentVersionId ?? null,
    });
    await emit(supabase, runId, sink, {
      type: 'version.committed', stage: 'completed', message: 'A new application version is ready.',
      payload: { versionId, changeSummary: generated.changeSummary, knownLimitations: generated.knownLimitations },
    }).catch(() => undefined);
    return { versionId, files, review };
  } catch (error) {
    await updateRun(supabase, runId, {
      status: 'failed', current_stage: 'failed', lease_expires_at: null,
      error_message: publicFailureMessage(error),
    }).catch(() => undefined);
    const { data: project } = await supabase.from('projects').select('current_version_id').eq('id', projectId).maybeSingle();
    await supabase.from('projects').update({ status: project?.current_version_id ? 'ready' : 'failed' }).eq('id', projectId);
    await emit(supabase, runId, sink, {
      type: 'run.failed', stage: 'failed', message: publicFailureMessage(error),
      payload: { code: error instanceof AIConfigurationError ? 'AI_CONFIGURATION_REQUIRED' : 'BUILD_FAILED' },
    }).catch(() => undefined);
    throw error;
  }
}

async function getRetryCount(supabase: SupabaseClient, runId: string) {
  const { data } = await supabase.from('build_runs').select('repair_count').eq('id', runId).single();
  return data?.repair_count ?? 0;
}
