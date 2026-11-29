import { HttpError } from '@/lib/http';
import { createServerSupabase } from '@/lib/supabase/server';

export async function requireUser() {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new HttpError(401, 'AUTH_REQUIRED', 'Start an anonymous session before using AppForge.');
  return { supabase, user: data.user };
}

export async function requireProject(supabase: Awaited<ReturnType<typeof createServerSupabase>>, projectId: string) {
  const { data: project, error } = await supabase.from('projects').select('*').eq('id', projectId).single();
  if (error || !project) throw new HttpError(404, 'PROJECT_NOT_FOUND', 'Project not found or you do not have access to it.');
  return project;
}
