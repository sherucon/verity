import VerityApp from "@/components/VerityApp";

export default async function SessionPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;
  return <VerityApp initialSessionId={decodeURIComponent(sessionId)} />;
}
