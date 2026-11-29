import { NextResponse } from 'next/server';
import { errorResponse, HttpError } from '@/lib/http';
import { requireProject, requireUser } from '@/lib/services/auth';
import { validateAndSanitize } from '@/lib/preview/validate';
import type { GeneratedFiles } from '@/lib/types';

export async function GET(_request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await params;
    const { supabase } = await requireUser();
    const project = await requireProject(supabase, projectId);
    if (!project.current_version_id) throw new HttpError(404, 'PREVIEW_NOT_READY', 'This project does not have a completed version yet.');
    const { data: version, error } = await supabase.from('project_versions').select('id,version_no,files').eq('id', project.current_version_id).single();
    if (error || !version) throw new HttpError(404, 'VERSION_NOT_FOUND', 'Current version not found.');
    const validation = validateAndSanitize(version.files as GeneratedFiles);
    if (!validation.valid || !validation.sanitized) throw new HttpError(422, 'PREVIEW_VALIDATION_FAILED', 'The current version failed preview validation. Restore a previous version or request a repair.');
    return NextResponse.json({ data: { projectId, versionId: version.id, versionNo: version.version_no, files: validation.sanitized } });
  } catch (error) { return errorResponse(error); }
}
