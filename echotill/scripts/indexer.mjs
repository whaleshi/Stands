import { setTimeout as wait } from "node:timers/promises";

const origin = process.env.ECHOTILL_INDEX_ORIGIN ?? "http://127.0.0.1:4180";
const once = process.argv.includes("--once");
let latest;
let loggedAt = 0;
let failed = false;

do {
  try {
    const response = await fetch(new URL("/api/market", origin), { signal: AbortSignal.timeout(25_000), cache: "no-store" });
    if (!response.ok) throw new Error(`index HTTP ${response.status}`);
    const { status } = await response.json();
    const label = `${status.bound ? "bound" : "unbound"} · ${status.openedAt ? "open" : "pending"}`;
    if (failed || latest !== label || once || Date.now() - loggedAt >= 30_000) {
      console.log(`Elysium ${status.indexedThrough}/${status.chainHead} · ${label}`);
      loggedAt = Date.now();
    }
    latest = label;
    failed = false;
  } catch (error) {
    if (!failed || once) console.error("Echotill index:", error.message);
    failed = true;
    if (once) process.exitCode = 1;
  }
  if (!once) await wait(6000);
} while (!once);
