import type { Metadata } from "next";
import { TillDetail } from "@/components/till-detail";
import { readReferralMinimum } from "@/lib/server/indexer";
import { parseTillId, tillShareContent, tillShareImagePath, tillShareLocale, tillSharePath, tillShareSize } from "@/lib/till-share";

type TillPageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ lang?: string | string[] }>;
};

export async function generateMetadata({ params, searchParams }: TillPageProps): Promise<Metadata> {
  const id = parseTillId((await params).id);
  if (!id) return { title: "Till" };

  const locale = tillShareLocale((await searchParams).lang);
  const referralMinimum = await readReferralMinimum().catch(() => undefined);
  const { title, description, alt } = tillShareContent(id, locale, referralMinimum);
  const socialTitle = `${title} · Echotill`;
  const image = { url: tillShareImagePath(id, locale, referralMinimum), alt };

  return {
    title,
    description,
    openGraph: {
      type: "website",
      locale: locale === "zh" ? "zh_CN" : "en_US",
      url: tillSharePath(id, locale),
      title: socialTitle,
      description,
      images: [{ ...image, ...tillShareSize }],
    },
    twitter: { card: "summary_large_image", site: "@elysiumechotill", title: socialTitle, description, images: [image] },
  };
}

export default async function Page({ params }: TillPageProps) {
  const id = parseTillId((await params).id);
  return <TillDetail key={id} id={id} />;
}
