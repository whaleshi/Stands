import { isAddress, type Address } from "viem";
import { encodeSnapshot } from "@/lib/live-market";
import { readAccount } from "@/lib/server/indexer";
import { busyResponse, createRequestBudget, createWorkCache, RequestBusyError } from "@/lib/server/request-budget";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const limit = createRequestBudget({ burst: 72, perMinute: 900 }, { burst: 20, perMinute: 120 });
const accountJson = createWorkCache<string>(256, 12);

export async function GET(request: Request) {
  const limited = limit(request);
  if (limited) return limited;
  const wallet = new URL(request.url).searchParams.get("address");
  if (!wallet || !isAddress(wallet, { strict: false })) return Response.json({ error: "Invalid wallet" }, { status: 400 });
  const address = wallet.toLowerCase() as Address;
  try {
    const body = await accountJson(address, 2500, async () => encodeSnapshot(await readAccount(address)));
    return new Response(body, {
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof RequestBusyError) return busyResponse();
    return Response.json({ error: "Elysium wallet data unavailable" }, { status: 503 });
  }
}
