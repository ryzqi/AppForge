import { NextResponse } from 'next/server';
import { errorResponse, HttpError } from '@/lib/http';
import { requireUser } from '@/lib/services/auth';

export async function GET(request: Request, { params }: { params: Promise<{ runId: string }> }) {
  try {
    const { runId } = await params;
    const { supabase } = await requireUser();
    const { data: run, error: runError } = await supabase.from('build_runs').select('id').eq('id', runId).single();
    if (runError || !run) throw new HttpError(404, 'RUN_NOT_FOUND', 'Build run not found.');
    const after = Number(new URL(request.url).searchParams.get('after') || 0);
    const { data, error } = await supabase.from('run_events').select('*').eq('run_id', runId).gt('id', after).order('id', { ascending: true }).limit(200);
    if (error) throw error;
    return NextResponse.json({ data: data ?? [] });
  } catch (error) { return errorResponse(error); }
}
