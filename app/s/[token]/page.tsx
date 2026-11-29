import { SharedPreview } from '@/components/workspace/shared-preview';

export default async function SharedPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <SharedPreview token={token} />;
}
