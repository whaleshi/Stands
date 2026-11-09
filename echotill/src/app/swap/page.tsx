import type { Metadata } from "next";
import { Swap } from "@/components/swap";

export const metadata: Metadata = { title: "Swap" };

export default async function Page({ searchParams }: { searchParams: Promise<{ till?: string | string[] }> }) {
  const { till } = await searchParams;
  const candidate = typeof till === "string" && /^\d{1,4}$/.test(till) ? Number(till) : 0;
  return <Swap candidate={candidate} />;
}
