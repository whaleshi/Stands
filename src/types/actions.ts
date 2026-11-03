import type { CreateDraft, IncomeRole, Quote } from "../lib/domain";
export type ActionSheet =
  | { type: "rules" }
  | { type: "wallet"; resume?: ActionSheet }
  | { type: "account"; resume?: ActionSheet }
  | { type: "create"; draft: CreateDraft }
  | { type: "trade"; tokenId: string; quote: Quote; quotedAt: number }
  | { type: "claim"; tokenId: string }
  | { type: "withdraw"; tokenId: string; role: IncomeRole }
  | { type: "share"; tokenId: string; sourceRole?: "creator" | "endorser" | "community" }
  | { type: "payout" };
export type OpenSheet = (sheet: ActionSheet) => void;
