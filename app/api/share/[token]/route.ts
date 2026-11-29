import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { errorResponse, HttpError } from '@/lib/http';
import { createServiceSupabase } from '@/lib/supabase/server';
import { validateAndSanitize } from '@/lib/preview/validate';
import type { GeneratedFiles } from '@/lib/types';

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    if (!/^[A-Za-z0-9_-]{24,80}$/.test(token)) throw new HttpError(404, 'SHARE_NOT_FOUND', 'Share link not found.');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const supabase = createServiceSupabase();
    const { data: share, error: shareError } = await supabase.from('project_shares').select('id,project_id,version_id,revoked_at').eq('token_hash', tokenHash).single();
    if (shareError || !share || share.revoked_at) throw new HttpError(404, 'SHARE_NOT_FOUND', 'This share link is unavailable.');
    const { data: version, error: versionError } = await supabase.from('project_versions').select('id,version_no,files').eq('id', share.version_id).single();
    if (versionError || !version) throw new HttpError(404, 'SHARE_NOT_FOUND', 'Shared version not found.');
    const validation = validateAndSanitize(version.files as GeneratedFiles);
    if (!validation.valid || !validation.sanitized) throw new HttpError(422, 'PREVIEW_VALIDATION_FAILED', 'This shared version cannot be previewed safely.');
    return NextResponse.json({ data: { versionId: version.id, versionNo: version.version_no, files: validation.sanitized } }, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) { return errorResponse(error); }
}
