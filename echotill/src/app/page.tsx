import type { Metadata } from "next";
import { Home } from "@/components/home";
import { homePath, parseLocale } from "@/lib/locale";

const homeShare = {
  en: {
    title: "Echotill · Light a till. Earn HYPE.",
    description: "Light a till to share in public HYPE rewards. Share your link to earn commissions on first and repeat buys.",
    alt: "Echotill receipt with a silver till. Light a till. Earn HYPE.",
  },
  zh: {
    title: "Echotill · 点亮机器，赚取 HYPE",
    description: "点亮分 HYPE，分享链接赚首单和复购佣金。",
    alt: "Echotill 小票和银色收银机。点亮机器，赚取 HYPE。",
  },
};

export async function generateMetadata({ searchParams }: {
  searchParams: Promise<{ lang?: string | string[] }>;
}): Promise<Metadata> {
  const { lang } = await searchParams;
  const locale = parseLocale(lang) ?? "en";
  const { title, description, alt } = homeShare[locale];
  const url = homePath(locale);
  const image = { url: `/images/echotill-share-${locale}.jpg`, width: 1200, height: 630, alt };

  return {
    description,
    alternates: { canonical: url, languages: { en: "/", "zh-CN": homePath("zh") } },
    openGraph: {
      type: "website", siteName: "Echotill", locale: locale === "zh" ? "zh_CN" : "en_US",
      url, title, description, images: [image],
    },
    twitter: { card: "summary_large_image", site: "@elysiumechotill", title, description, images: [image] },
  };
}

export default function Page() {
  return <Home />;
}
