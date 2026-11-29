import type { SupabaseClient } from '@supabase/supabase-js';

export async function appendRunEvent(
  supabase: SupabaseClient,
  runId: string,
  event: { type: string; stage?: string; agent?: string; message?: string; payload?: Record<string, unknown> },
) {
  const { data, error } = await supabase.from('run_events').insert({
    run_id: runId,
    event_type: event.type,
    stage: event.stage ?? null,
    agent_name: event.agent ?? null,
    message: event.message ?? null,
    payload: event.payload ?? {},
  }).select('*').single();
  if (error) throw error;
  return data;
}

export async function updateRun(supabase: SupabaseClient, runId: string, values: Record<string, unknown>) {
  const { error } = await supabase.from('build_runs').update(values).eq('id', runId);
  if (error) throw error;
}
