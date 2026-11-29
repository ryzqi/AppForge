import { NextResponse } from 'next/server';
import { errorResponse, HttpError } from '@/lib/http';
import { requireProject, requireUser } from '@/lib/services/auth';

export async function POST(_request: Request, { params }: { params: Promise<{ projectId: string; versionId: string }> }) {
  try {
    const { projectId, versionId } = await params;
    const { supabase } = await requireUser();
    await requireProject(supabase, projectId);
    const { data: target, error: targetError } = await supabase.from('project_versions').select('*').eq('id', versionId).eq('project_id', projectId).single();
    if (targetError || !target) throw new HttpError(404, 'VERSION_NOT_FOUND', 'Version not found.');
    const { data: newVersionId, error } = await supabase.rpc('commit_project_version', {
      p_project_id: projectId,
      p_run_id: null,
      p_files: target.files,
      p_prd: target.prd,
      p_architecture: target.architecture,
      p_review: target.review,
      p_change_summary: `Restored from version ${target.version_no}`,
      p_parent_version_id: target.id,
    });
    if (error) throw error;
    return NextResponse.json({ data: { versionId: newVersionId } });
  } catch (error) { return errorResponse(error); }
}
