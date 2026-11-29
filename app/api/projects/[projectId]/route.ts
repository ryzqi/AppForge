import { NextResponse } from 'next/server';
import { errorResponse } from '@/lib/http';
import { requireProject, requireUser } from '@/lib/services/auth';

export async function GET(_request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await params;
    const { supabase } = await requireUser();
    const project = await requireProject(supabase, projectId);
    let version = null;
    if (project.current_version_id) {
      const { data, error } = await supabase.from('project_versions').select('*').eq('id', project.current_version_id).single();
      if (error) throw error;
      version = data;
    }
    const { data: messages, error: messagesError } = await supabase.from('project_messages').select('id,role,agent_name,content,metadata,created_at,run_id').eq('project_id', projectId).order('created_at', { ascending: false }).limit(100);
    if (messagesError) throw messagesError;
    const { data: activeRun } = await supabase.from('build_runs').select('id,status,current_stage,error_message,created_at').eq('project_id', projectId).in('status', ['queued','planning','architecting','awaiting_approval','generating','validating','reviewing']).maybeSingle();
    const { data: latestRun } = await supabase.from('build_runs').select('id,status,current_stage,error_message,created_at,lease_expires_at').eq('project_id', projectId).order('created_at', { ascending: false }).limit(1).maybeSingle();
    return NextResponse.json({ data: { project, version, messages: (messages ?? []).reverse(), activeRun, latestRun } });
  } catch (error) { return errorResponse(error); }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await params;
    const { supabase } = await requireUser();
    await requireProject(supabase, projectId);
    const { error } = await supabase.from('projects').delete().eq('id', projectId);
    if (error) throw error;
    return NextResponse.json({ data: { deleted: true } });
  } catch (error) { return errorResponse(error); }
}
