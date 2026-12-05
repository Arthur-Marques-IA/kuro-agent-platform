import { proxyJson } from "@/lib/api";

/** O que promover este agente para `to` mudaria, sem gravar: direção, campos, diff e avisos. */
export async function GET(request: Request, { params }: { params: Promise<{ type: string }> }) {
  const { type } = await params;
  const to = new URL(request.url).searchParams.get("to") ?? "";
  return proxyJson(`/agents/${encodeURIComponent(type)}/promote/preview?${new URLSearchParams({ to })}`);
}
