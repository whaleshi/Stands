import type { Metadata } from "next";
import { Rarity } from "@/components/rarity";

export const metadata: Metadata = { title: "Rarity" };
export default function Page() { return <Rarity />; }
