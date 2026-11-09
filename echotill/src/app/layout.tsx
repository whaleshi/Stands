import type { Metadata, Viewport } from "next";
import "@fontsource-variable/manrope";
import "./globals.css";
import { AppProvider } from "@/components/providers";
import { AppShell } from "@/components/shell";

export const metadata: Metadata = {
  metadataBase: new URL("https://echotill.xyz"),
  title: { default: "Echotill · Your till rings again", template: "%s · Echotill" },
  description: "Light a till to share in HYPE rewards. Invite buyers and earn commissions on first and repeat buys. Echotill on Elysium.",
  icons: { icon: "/mark.svg" },
};

export const viewport: Viewport = { themeColor: "#e4e4e3", colorScheme: "light" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body id="top"><AppProvider><AppShell>{children}</AppShell></AppProvider></body></html>;
}
