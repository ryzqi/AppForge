import type { SupabaseClient } from '@supabase/supabase-js';
import type { ArchitectureSpec, GeneratedFiles, ProductSpec, ReviewResult } from '@/lib/types';

export async function commitVersion(input: {
  supabase: SupabaseClient;
  projectId: string;
  runId: string | null;
  files: GeneratedFiles;
  prd: ProductSpec | null;
  architecture: ArchitectureSpec | null;
  review: ReviewResult | null;
  changeSummary: string;
  parentVersionId?: string | null;
}) {
  const { data, error } = await input.supabase.rpc('commit_project_version', {
    p_project_id: input.projectId,
    p_run_id: input.runId,
    p_files: input.files,
    p_prd: input.prd,
    p_architecture: input.architecture,
    p_review: input.review,
    p_change_summary: input.changeSummary,
    p_parent_version_id: input.parentVersionId ?? null,
  });
  if (error) throw error;
  return data as string;
}
