export const externalFeeCopy = {
  market: ["外部币买入、卖出各收取 1% Stands 服务费，原协议费用与 Gas 另计。", "External buys and sells each incur a 1% Stands service fee. Protocol fees and gas are separate."],
  split: ["本次交易额外收取 1% Stands 服务费，其中 20% 用于平台币回购销毁，80% 进入平台收入钱包。原协议费用与 Gas 单独展示。", "This trade incurs an additional 1% Stands service fee: 20% funds platform-token buybacks and burns, and 80% goes to the platform revenue wallet. Protocol fees and gas are shown separately."],
  protocol: ["外部代币沿用原协议的发行、费用和交易限制。Stands 额外收取的 1% 服务费按 20% 回购、80% 平台收入分配，不适用本站站台奖励和 7 天期限。", "External tokens retain their original issuance, fees and trading limits. The additional 1% Stands fee is split 20% to buybacks and 80% to platform revenue, with no Stands endorsement reward or 7-day window."],
  funding: ["本站发行费与外部交易服务费按各自规则分配，归集为 HYPE 回购资金，再分批买入并销毁平台币。资金归集、实际买入和实际销毁分别统计。", "Stands issuance fees and external trading service fees follow their own allocation rules. HYPE is collected for batch platform-token purchases and burns. Collection, actual purchases and actual burns are tracked separately."],
  source: ["外部代币买入、卖出额外收取 1% Stands 服务费，其中 20% 归集用于回购销毁平台币，80% 进入平台收入钱包。实际回购和销毁以执行记录为准。", "External buys and sells incur an additional 1% Stands fee. Of that fee, 20% is collected for platform-token buybacks and burns, and 80% goes to platform revenue. Actual purchases and burns follow execution records."],
  denominator: ["本项占 Stands 实际服务费的 20%，折合计费交易金额的 0.2%。", "This is 20% of the Stands service fee actually collected, equivalent to 0.2% of the chargeable trade amount."],
  revenue: ["本站发行币手续费的 30% 与外部交易服务费的 80% 分别核算。用户已归属收入、待认领奖励及回购资金不计入平台收入。", "30% of Stands-issued token fees and 80% of external service fees are accounted for separately. User-earned income, unclaimed rewards and buyback funds are excluded from platform revenue."],
  collected: ["回购资金在成交后归集，按批次执行，无需等待 7 天站台期限。实际买入和销毁以执行记录为准。", "Buyback funds are collected after execution and spent in batches, without a 7-day endorsement wait. Actual purchases and burns follow execution records."],
  submitted: ["交易已提交，等待链上确认。", "Transaction submitted. Waiting for on-chain confirmation."],
  completed: ["交易已完成。本次收取的 Stands 服务费已按 20% 回购、80% 平台收入分配。", "Trade completed. The collected Stands fee was split 20% to buybacks and 80% to platform revenue."],
  failed: ["本次交易未成功执行，不收取 Stands 服务费。已发生的网络 Gas 按实际规则处理。", "This trade did not execute successfully. No Stands service fee is charged. Any network gas incurred follows the network’s rules."],
} as const;
