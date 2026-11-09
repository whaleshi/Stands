import type { Metadata } from "next";
import { Desk } from "@/components/desk";

export const metadata: Metadata = { title: "My Tills" };
export default function Page() { return <Desk />; }
