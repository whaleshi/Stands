import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import type { Locale } from "@/lib/locale";
import { readReferralMinimum } from "@/lib/server/indexer";
import { busyResponse, createRequestBudget, createWorkCache, RequestBusyError } from "@/lib/server/request-budget";
import { parseTillId, tillShareContent, tillShareLocale, tillShareSize } from "@/lib/till-share";

const paper = "#f7f4eb";
const muted = "#58564e";
const accent = "#a74710";
const receiptWidth = 1056;
const tornEdge = "M 0 0 " + "l 12 12 12 -12 ".repeat(receiptWidth / 24) + "Z";
const limit = createRequestBudget({ burst: 24, perMinute: 120 }, { burst: 12, perMinute: 60 });
const shareImages = createWorkCache<ArrayBuffer>(32, 3);

const latinFonts = [
  { name: "Manrope", file: "manrope-500.woff", weight: 500 },
  { name: "Manrope", file: "manrope-800.woff", weight: 800 },
] as const;
// These Noto Sans SC subsets cover the receipt copy and edition names.
const chineseFonts = [
  { name: "Receipt SC", file: "receipt-sc-500.woff", weight: 500 },
  { name: "Receipt SC", file: "receipt-sc-800.woff", weight: 800 },
] as const;

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const limited = limit(request);
  if (limited) return limited;
  const id = parseTillId((await params).id);
  if (!id) return new Response(null, { status: 404 });

  const locale = tillShareLocale(new URL(request.url).searchParams.get("lang"));
  const referralMinimum = await readReferralMinimum().catch(() => undefined);
  const hasMinimum = referralMinimum !== undefined;
  try {
    const bytes = await shareImages(`${id}:${locale}:${referralMinimum ?? "unavailable"}`, hasMinimum ? 3_600_000 : 0,
      () => renderShareCard(id, locale, referralMinimum));
    return new Response(bytes, { headers: {
      "Content-Type": "image/png",
      "Cache-Control": hasMinimum ? "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800" : "no-store",
    } });
  } catch (error) {
    if (error instanceof RequestBusyError) return busyResponse();
    throw error;
  }
}

async function renderShareCard(id: number, locale: Locale, referralMinimum?: bigint) {
  const chinese = locale === "zh";
  const card = tillShareContent(id, locale, referralMinimum);
  const fontDirectory = join(process.cwd(), "src/app/m/[id]/share-card/fonts");
  const fontFiles = chinese ? [...latinFonts, ...chineseFonts] : latinFonts;
  const [fonts, jpeg] = await Promise.all([
    Promise.all(fontFiles.map(async ({ name, file, weight }) => ({
      name, weight, data: await readFile(join(fontDirectory, file)),
    }))),
    sharp(join(process.cwd(), "public", card.photo)).resize(336, 336).jpeg({ quality: 90 }).toBuffer(),
  ]);
  const image = `data:image/jpeg;base64,${jpeg.toString("base64")}`;

  const png = new ImageResponse(
    (
      <div style={{ ...tillShareSize, display: "flex", flexDirection: "column", alignItems: "center", background: "#222321", color: "#1b1c1b", paddingTop: 40, fontFamily: chinese ? "Receipt SC" : "Manrope", fontWeight: 500 }}>
        <div style={{ display: "flex", position: "relative", width: 1096, height: 44, background: "#373833" }}>
          <div style={{ position: "absolute", left: 12, right: 12, bottom: 0, height: 13, background: "#10110f" }} />
          <div style={{ position: "absolute", right: 16, top: 10, width: 9, height: 9, background: "#f8a34e" }} />
        </div>
        <div style={{ display: "flex", width: receiptWidth, height: 465, background: paper, alignItems: "center", justifyContent: "space-between", padding: "0 48px" }}>
          <div style={{ display: "flex", flexDirection: "column", width: 552 }}>
            <div style={{ display: "flex", fontFamily: "Manrope", fontSize: 34, letterSpacing: -1.5, fontWeight: 800 }}>
              <span>Echoti</span><span style={{ color: accent }}>ll</span>
            </div>
            <div style={{ display: "flex", fontSize: 78, fontWeight: 800, letterSpacing: chinese ? -1 : -4, lineHeight: 1.12, marginTop: 8 }}>
              {card.title}
            </div>
            <div style={{ display: "flex", margin: "20px 0", borderTop: "2px dashed #bfb6a3" }} />
            <div style={{ display: "flex", fontSize: 56, fontWeight: 800, letterSpacing: chinese ? -1 : -2.5, color: accent, lineHeight: 1.08 }}>
              {card.cashback}
            </div>
            <div style={{ display: "flex", color: muted, fontSize: 26, marginTop: 7 }}>{card.cashbackNote}</div>
            <div style={{ display: "flex", gap: 48, marginTop: 31 }}>
              <div style={{ display: "flex", flexDirection: "column" }}>
                <span style={{ fontSize: 30, fontWeight: 800 }}>{card.window}</span>
                <span style={{ fontSize: 22, color: muted }}>{card.windowLabel}</span>
              </div>
              {card.minimumFirstBuy && <div style={{ display: "flex", flexDirection: "column" }}>
                <span style={{ fontSize: 30, fontWeight: 800 }}>{card.minimumFirstBuy}</span>
                <span style={{ fontSize: 22, color: muted }}>{card.minimumLabel}</span>
              </div>}
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", width: 336 }}>
            <img src={image} width={336} height={336} alt={card.editionName} />
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: 14 }}>
              <span style={{ fontSize: 30, fontWeight: 800 }}>{card.editionName}</span>
              <span style={{ fontSize: 24, color: muted }}>{card.rarityName}</span>
            </div>
          </div>
        </div>
        <svg width={receiptWidth} height={12} viewBox={`0 0 ${receiptWidth} 12`}>
          <path d={tornEdge} fill={paper} />
        </svg>
      </div>
    ),
    { ...tillShareSize, fonts },
  );
  return png.arrayBuffer();
}
