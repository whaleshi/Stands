import type { ExternalTradingAdapter } from "../providers/ExternalTradingProvider";
// Supply verified quote, wallet execution, receipt and fee-ledger APIs here.
// Without them, external trade buttons remain disabled and unknown amounts are “—”.
export const externalAdapter: ExternalTradingAdapter | null = null;
