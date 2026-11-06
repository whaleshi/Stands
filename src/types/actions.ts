import type { StandsQuote } from '../lib/stands-client';
import type { CreateDraft, IncomeRole, Quote } from "../lib/domain";
import type { ShareIntent } from "../lib/share-content";
import type { ExternalQuote } from "../lib/external-fees";
import type { LaunchIdea } from "../lib/launch-ideas";
export type ActionSheet =
  | { type: "onchain-trade"; tokenId: string; quote: StandsQuote; minimumOut: bigint }
  | { type: "rules" }
  | { type: "external-trade"; assetId: string; quote: ExternalQuote }
  | { type: "external-share"; assetId: string }
  | { type: "wallet"; resume?: ActionSheet }
  | { type: "account"; resume?: ActionSheet }
  | { type: "create"; draft: CreateDraft; ideaId?: LaunchIdea["id"]; useIdeaMedia?: boolean }
  | { type: "trade"; tokenId: string; quote: Quote; quotedAt: number }
  | { type: "claim"; tokenId: string }
  | { type: "withdraw"; tokenId: string; role: IncomeRole }
  | { type: "share"; tokenId: string; intent?: ShareIntent; sourceRole?: "creator" | "endorser" | "community" }
  | { type: "payout" };
export type OpenSheet = (sheet: ActionSheet) => void;
