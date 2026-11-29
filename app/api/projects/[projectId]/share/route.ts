import { createHash, randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { errorResponse, HttpError } from '@/lib/http';
import { requireProject, requireUser } from '@/lib/services/auth';

const shareSchema = z.object({ versionId: z.string().uuid().optional() });

export async function GET(_request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await params;
    const { supabase } = await requireUser();
    await requireProject(supabase, projectId);
    // Tokens are hashed at rest, so a link's URL can never be shown again; this lists them for revocation only.
    const { data, error } = await supabase.from('project_shares').select('id,version_id,created_at,revoked_at').eq('project_id', projectId).order('created_at', { ascending: false }).limit(50);
    if (error) throw error;
    return NextResponse.json({ data: data ?? [] });
  } catch (error) { return errorResponse(error); }
}

export async function POST(request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await params;
    const { supabase } = await requireUser();
    const project = await requireProject(supabase, projectId);
    const body = shareSchema.parse(await request.json());
    const versionId = body.versionId ?? project.current_version_id;
    if (!versionId) throw new HttpError(409, 'NO_VERSION_TO_SHARE', 'Build an application before sharing it.');
    const { data: version, error: versionError } = await supabase.from('project_versions').select('id').eq('id', versionId).eq('project_id', projectId).single();
    if (versionError || !version) throw new HttpError(404, 'VERSION_NOT_FOUND', 'The selected version does not belong to this project.');

    const token = randomBytes(24).toString('base64url');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const { data: share, error } = await supabase.from('project_shares').insert({ project_id: projectId, version_id: versionId, token_hash: tokenHash }).select('id').single();
    if (error) throw error;
    const origin = (process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin).replace(/\/+$/, '');
    return NextResponse.json({ data: { id: share.id, url: `${origin}/s/${token}`, versionId } }, { status: 201 });
  } catch (error) { return errorResponse(error); }
}


export async function DELETE(request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await params;
    const { supabase } = await requireUser();
    await requireProject(supabase, projectId);
    const body = z.object({ shareId: z.string().uuid() }).parse(await request.json());
    const { data, error } = await supabase.from('project_shares').update({ revoked_at: new Date().toISOString() }).eq('id', body.shareId).eq('project_id', projectId).select('id').maybeSingle();
    if (error) throw error;
    if (!data) throw new HttpError(404, 'SHARE_NOT_FOUND', 'Share link not found.');
    return NextResponse.json({ data: { revoked: true } });
  } catch (error) { return errorResponse(error); }
}
