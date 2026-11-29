import { NextResponse } from 'next/server';
import { errorResponse, HttpError } from '@/lib/http';
import { requireUser } from '@/lib/services/auth';

export async function GET(_request: Request, { params }: { params: Promise<{ runId: string }> }) {
  try {
    const { runId } = await params;
    const { supabase } = await requireUser();
    const { data, error } = await supabase.from('build_runs').select('id,project_id,status,current_stage,user_request,prd,architecture,validation,review,retry_count,error_message,lease_expires_at,created_at,updated_at,completed_at').eq('id', runId).single();
    if (error || !data) throw new HttpError(404, 'RUN_NOT_FOUND', 'Build run not found.');
    return NextResponse.json({ data });
  } catch (error) { return errorResponse(error); }
}
