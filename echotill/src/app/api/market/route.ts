import { encodeSnapshot } from "@/lib/live-market";
import { readMarket } from "@/lib/server/indexer";
import { createRequestBudget } from "@/lib/server/request-budget";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const limit = createRequestBudget({ burst: 120, perMinute: 1800 }, { burst: 24, perMinute: 150 });
let cached: { snapshot: Awaited<ReturnType<typeof readMarket>>; body: string } | undefined;

export async function GET(request: Request) {
  const limited = limit(request);
  if (limited) return limited;
  try {
    const snapshot = await readMarket();
    if (cached?.snapshot !== snapshot) cached = { snapshot, body: encodeSnapshot(snapshot) };
    return new Response(cached.body, {
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Echotill index:", (error as { shortMessage?: string; message?: string }).shortMessage ?? (error as Error).message);
    return Response.json({ error: "Elysium index unavailable" }, { status: 503 });
  }
}
