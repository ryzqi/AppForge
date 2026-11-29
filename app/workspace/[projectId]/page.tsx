import { ProjectWorkspace } from '@/components/workspace/project-workspace';

type WorkspaceSearchParams = Record<string, string | string[] | undefined>;

export default async function WorkspacePage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<WorkspaceSearchParams>;
}) {
  const [{ projectId }, query] = await Promise.all([params, searchParams]);
  const prompt = Array.isArray(query.prompt) ? query.prompt[0] : query.prompt;
  return <ProjectWorkspace projectId={projectId} initialPrompt={prompt || ''} />;
}
