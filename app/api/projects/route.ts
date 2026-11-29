import { NextResponse } from 'next/server';
import { z } from 'zod';
import { errorResponse, HttpError } from '@/lib/http';
import { requireUser } from '@/lib/services/auth';

const createProjectSchema = z.object({
  name: z.string().trim().min(1).max(80).default('Untitled App'),
  description: z.string().max(500).optional().nullable(),
});

export async function GET() {
  try {
    const { supabase } = await requireUser();
    const { data, error } = await supabase.from('projects').select('id,name,description,status,current_version_id,created_at,updated_at').order('updated_at', { ascending: false }).limit(50);
    if (error) throw error;
    return NextResponse.json({ data: data ?? [] });
  } catch (error) { return errorResponse(error); }
}

export async function POST(request: Request) {
  try {
    const { supabase, user } = await requireUser();
    const body = createProjectSchema.parse(await request.json());
    const { count, error: countError } = await supabase.from('projects').select('id', { count: 'exact', head: true }).eq('owner_id', user.id);
    if (countError) throw countError;
    if ((count ?? 0) >= 20) throw new HttpError(429, 'PROJECT_LIMIT_REACHED', 'This anonymous workspace can contain up to 20 projects.');
    const { data, error } = await supabase.from('projects').insert({
      owner_id: user.id,
      name: body.name,
      description: body.description ?? null,
      status: 'draft',
    }).select('*').single();
    if (error) throw error;
    return NextResponse.json({ data }, { status: 201 });
  } catch (error) { return errorResponse(error); }
}
