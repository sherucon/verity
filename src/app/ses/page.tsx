import VerityApp from "@/components/VerityApp";

function resolveSessionId(
  params: Record<string, string | string[] | undefined>
): string | null {
  const raw =
    params[""] ??
    params.id ??
    params.session ??
    params.session_id ??
    params.sid;
  if (Array.isArray(raw)) return raw[0] || null;
  if (raw) return raw;

  const entries = Object.entries(params);
  if (entries.length === 1) {
    const [key, value] = entries[0];
    if (!value && key) return key;
    if (key === "" && typeof value === "string" && value) return value;
  }
  return null;
}

export default async function SessionQueryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  return <VerityApp initialSessionId={resolveSessionId(params)} />;
}
