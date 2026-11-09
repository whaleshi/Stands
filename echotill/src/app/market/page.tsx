import type { Metadata } from "next";
import { Marketplace } from "@/components/marketplace";
import { EDITIONS } from "@/lib/rarity";

export const metadata: Metadata = { title: "Machine Market" };

export default async function Page({ searchParams }: { searchParams: Promise<{ edition?: string | string[] }> }) {
  const { edition } = await searchParams;
  const key = EDITIONS.find((item) => item.key === edition)?.key;
  return <Marketplace key={key ?? "all"} initialEdition={key} />;
}
