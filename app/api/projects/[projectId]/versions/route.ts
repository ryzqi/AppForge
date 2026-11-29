import { NextResponse } from 'next/server';
import { errorResponse } from '@/lib/http';
import { requireProject, requireUser } from '@/lib/services/auth';

export async function GET(_request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await params;
    const { supabase } = await requireUser();
    await requireProject(supabase, projectId);
    const { data, error } = await supabase.from('project_versions').select('id,version_no,parent_version_id,status,change_summary,created_at,review').eq('project_id', projectId).order('version_no', { ascending: false }).limit(30);
    if (error) throw error;
    return NextResponse.json({ data: data ?? [] });
  } catch (error) { return errorResponse(error); }
}
