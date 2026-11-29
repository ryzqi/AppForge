import { NextResponse } from 'next/server';
import { z } from 'zod';
import { errorResponse, HttpError } from '@/lib/http';
import { requireProject, requireUser } from '@/lib/services/auth';

const storageSchema = z.object({
  projectId: z.string().uuid(),
  action: z.enum(['get', 'set', 'remove']),
  key: z.string().trim().min(1).max(80).regex(/^[a-zA-Z0-9:_-]+$/, 'Storage keys may contain letters, numbers, colon, underscore, and hyphen only.'),
  value: z.unknown().optional(),
});

export async function POST(request: Request) {
  try {
    const { supabase } = await requireUser();
    const body = storageSchema.parse(await request.json());
    await requireProject(supabase, body.projectId);

    if (body.action === 'get') {
      const { data, error } = await supabase.from('app_data').select('value').eq('project_id', body.projectId).eq('key', body.key).maybeSingle();
      if (error) throw error;
      return NextResponse.json({ data: { value: data?.value ?? null } });
    }

    if (body.action === 'remove') {
      const { error } = await supabase.from('app_data').delete().eq('project_id', body.projectId).eq('key', body.key);
      if (error) throw error;
      return NextResponse.json({ data: { removed: true } });
    }

    const serialized = JSON.stringify(body.value ?? null);
    if (Buffer.byteLength(serialized, 'utf8') > 16_384) throw new HttpError(413, 'VALUE_TOO_LARGE', 'A single stored value cannot exceed 16 KB.');
    const { data: existing, error: listError } = await supabase.from('app_data').select('key,value').eq('project_id', body.projectId);
    if (listError) throw listError;
    const totalBytes = (existing ?? []).filter((row) => row.key !== body.key).reduce((sum, row) => sum + Buffer.byteLength(JSON.stringify(row.value), 'utf8'), 0) + Buffer.byteLength(serialized, 'utf8');
    if (totalBytes > 100_000) throw new HttpError(413, 'PROJECT_STORAGE_LIMIT', 'This app has reached its 100 KB data storage limit.');
    const { error } = await supabase.from('app_data').upsert({ project_id: body.projectId, key: body.key, value: body.value ?? null }, { onConflict: 'project_id,key' });
    if (error) throw error;
    return NextResponse.json({ data: { saved: true } });
  } catch (error) { return errorResponse(error); }
}
