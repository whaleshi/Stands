export type Bilingual<T = string> = readonly [T, T];
export type RuleBlock =
  | { type: "paragraph" | "subheading"; text: Bilingual }
  | { type: "list"; items: Bilingual<string[]>; ordered: boolean }
  | { type: "table"; headers: Bilingual<string[]>; rows: Bilingual<string[][]> };
export type RuleSection = { title: Bilingual; blocks: RuleBlock[] };
const p = (zh: string, en: string): RuleBlock => ({ type: "paragraph", text: [zh, en] });
const sub = (zh: string, en: string): RuleBlock => ({ type: "subheading", text: [zh, en] });
const list = (zh: string[], en: string[], ordered = false): RuleBlock => ({ type: "list", items: [zh, en], ordered });
const table = (zh: string[], en: string[], zhRows: string[][], enRows: string[][]): RuleBlock => ({ type: "table", headers: [zh, en], rows: [zhRows, enRows] });
export const rulesUpdated = "2026-11-03";
export const rulesIntro: RuleBlock[] = [
  p("Stands 是 Elysium 上的社交代币发射台。你可以自主创建代币，也可以邀请指定 X 用户公开站台。本人逐币确认后，按规则获得交易手续费收入。", "Stands is a social token launchpad on Elysium. Create a token independently or invite a designated X user to publicly endorse it. Once the invitee confirms each token, they earn trading fee income under these rules."),
  p("本页适用于 Stands 官方发行、官方池交易及站内外部币聚合交易。初始供应、初始 FDV 和站台规则仅适用于相应的 Stands 发行产品；外部币服务费、平台币及 Bridge 按各自规则处理。各项功能的开放状态以对应页面为准。", "These rules cover official Stands launches, official-pool trading and external-token aggregation through Stands. Initial supply, initial FDV and endorsement rules apply only to the corresponding Stands launches. External service fees, the platform token and Bridge follow their own rules. Availability is shown on each page."),
  table(["关键规则", "说明"], ["Key rule", "Details"], [
    ["初始供应", "每币 10 亿枚，无增发"], ["初始估值", "首买前初始化 FDV 为 60 HYPE"], ["开盘限制", "前 60 秒，受限钱包累计最多买入 1%；创建者创建时首买豁免"], ["站台期限", "邀请模式须在 7 天内完成站台，才能取得窗口内暂存奖励"],
  ], [
    ["Initial supply", "1 billion tokens per launch, with no further minting"], ["Initial valuation", "Pre-buy initial FDV is 60 HYPE"], ["Opening limit", "During the first 60 seconds, capped wallets may buy 1% cumulatively. The creator’s designated launch buy is exempt."], ["Endorsement window", "Invitees must endorse within 7 days to receive rewards held during the window."],
  ]),
];
export const ruleSections: RuleSection[] = [
  { title: ["什么是站台", "What endorsement means"], blocks: [
    p("站台表示本人认可当前代币，愿意公开支持并帮助传播；不代表承诺币价，也不承担强制持续运营义务。", "Endorsement means the person recognizes this token and is willing to support and promote it publicly. It does not promise a token price or impose an obligation to operate the project continuously."),
    p("被填写为站台对象，仅表示被指定为该币的邀请对象，不代表本人发行、已经查看或已经认可。只有指定 X 用户完成身份验证、钱包确认，并明确确认当前代币，页面才显示「本人已站台」。", "Being named as an endorser only means that person was invited for this token. It does not mean they launched, viewed or approved it. The page shows “Endorsed” only after the designated X user verifies their identity, confirms their wallet and explicitly confirms this token."),
    p("同一个人可以收到多个代币邀请，每个币需要分别确认。确认一个币不会自动认可其他币。", "A person may receive invitations for multiple tokens. Each token requires separate confirmation; confirming one does not endorse any other."),
    p("平台不规定发帖次数，也不以公开发帖作为确认站台或领取收入的前提。分享入口由用户自行使用，平台不会自动代发推文。", "Stands does not require a number of posts or make public posting a condition of endorsement or income withdrawal. Users choose whether to share; Stands does not automatically post on their behalf."),
  ]},
  { title: ["如何参与和创建代币", "Participating and creating a token"], blocks: [
    p("普通浏览无需登录。创建代币、交易、领取钱包收入及跨链需要连接钱包；本人确认站台和管理本人收入，需要验证指定 X 身份。", "Browsing does not require login. Creating tokens, trading, withdrawing income to a wallet and bridging require a connected wallet. Confirming an endorsement and managing endorser income require verification of the designated X identity."),
    p("创建时可以选择两种模式：", "Choose one of two modes when creating a token:"),
    table(["模式", "如何选择", "收入规则"], ["Mode", "Selection", "Income rules"], [
      ["自主发行", "不指定站台对象", "发币者获得交易手续费的 10%，不产生站台奖励和 7 天站台期限"],
      ["邀请本人站台", "指定一个 X 账号", "发币者获得 5%；45% 站台份额按本人确认及超时规则处理"],
    ], [
      ["Self-launch", "No designated endorser", "The creator earns 10% of trading fees. No endorsement rewards or 7-day endorsement deadline."],
      ["Invite an endorser", "Designate an X account", "The creator earns 5%. The 45% endorser share follows the confirmation and expiry rules."],
    ]),
    p("创建时填写代币名称和简称，选择买入、卖出费率。图片、简介、项目 X、Telegram、网站和首买金额均可选。邀请模式还需填写可识别的站台对象 X 账号。", "Enter a token name and symbol, and select buy and sell fees. An image, description, project X, Telegram, website and initial buy amount are optional. Invitation mode also requires a recognizable endorser X account."),
    p("站台对象用于确定被邀请人和站台份额；项目 X 用于展示项目社交入口。填写项目 X 不会改变发行模式或分账。", "The endorser account identifies the invitee and endorser share. Project X is a displayed social link. Adding a project X link does not change the launch mode or fee allocation."),
    p("发行模式和站台对象在创建后固定，不支持切换、改绑或转让。X 账号改名不改变已绑定的指定对象。", "The mode and designated endorser are fixed after creation and cannot be switched, reassigned or transferred. Renaming an X account does not change its bound identity."),
    p("被邀请人尚未注册 Stands 时，也可以正常创建，站台期限照常开始。创建后，你可以通过邀请链接和分享卡片邀请本人；填写 X 账号不代表平台已经发送私信。", "A token may be created before its invitee registers with Stands; the endorsement window starts normally. After creation, invite them using the invitation link and share card. Entering an X account does not mean Stands has sent a direct message."),
  ]},
  { title: ["发行与初始流动性", "Issuance and initial liquidity"], blocks: [
    table(["项目", "规则"], ["Item", "Rule"], [
      ["发行网络", "Elysium"], ["初始供应量", "1,000,000,000 枚，无增发、无免费预留"], ["首买前初始化 FDV", "60 HYPE"], ["初始化单价", "0.00000006 HYPE／枚"], ["初始流动性", "全量供应单边入池，不预存 HYPE"], ["开盘方式", "创建后直接开池，无募集或毕业阶段"], ["官方 LP", "发行 LP 本金锁定，池内资产随正常买卖变化"], ["创建费用", "Stands 创建费为 0，Gas 与可选首买金额另计"],
    ], [
      ["Network", "Elysium"], ["Initial supply", "1,000,000,000 tokens; no further minting or free reserve"], ["Pre-buy initial FDV", "60 HYPE"], ["Initial unit price", "0.00000006 HYPE per token"], ["Initial liquidity", "The full supply enters a token-only pool, with no initial HYPE deposit"], ["Opening", "Pool opens directly after creation; no fundraising or graduation stage"], ["Official LP", "Launch LP principal is locked. Pool assets change through normal trading."], ["Creation fee", "Stands charges 0. Gas and any optional initial buy are separate."],
    ]),
    p("60 HYPE 是初始化估值。首笔买入前，池内 HYPE 储备为 0；后续买入才形成实际 HYPE 储备。初始估值不代表池内预存资金或最低兑付金额。", "60 HYPE is the initial valuation. Before the first buy, the pool holds 0 HYPE; subsequent buys form its actual HYPE reserve. Initial valuation is neither pre-funded liquidity nor a minimum redemption amount."),
    p("如果创建时安排首买，详情页会保留「初始 FDV 60 HYPE」，并展示启动交易结束后的实际价格和 FDV。首笔实际成交以当次报价为准。", "If creation includes an initial buy, the detail page retains “Initial FDV 60 HYPE” and shows the price and FDV after that launch transaction. The first execution follows its own quote."),
    p("Stands 的 FDV 使用初始发行量口径：官方池现价 × 初始发行的 10 亿枚。平台币销毁量及剩余供应单独展示。", "Stands calculates FDV using initial issuance: the current official-pool price multiplied by the original 1 billion tokens. Platform-token burns and remaining supply are shown separately."),
  ]},
  { title: ["交易与费用", "Trading and fees"], blocks: [
    p("业务代币和平台币通过 Elysium 上各自的 Stands 官方 V4 池交易。交易无需等待本人站台，也无需等待毕业或 HyperCore 上币。", "Business tokens and the platform token trade through their respective official Stands V4 pools on Elysium. Trading does not wait for endorsement, graduation or a HyperCore listing."),
    p("业务代币的买卖费率由发币者在创建时分别选择：", "The creator selects business-token buy and sell fees independently at creation:"),
    table(["费用", "规则"], ["Fee", "Rule"], [
      ["买入费", "默认 1%，可选 1%—10%"], ["卖出费", "默认 1%，可选 1%—10%"], ["设置步长", "1 个百分点"], ["创建后修改", "不允许"], ["收费资产", "HYPE"], ["额外终端交易费", "本站官方池：无；外部聚合服务费：1%"], ["普通代币转账", "无转账税"], ["网络 Gas", "单独计算和展示"],
    ], [
      ["Buy fee", "Default 1%; choose 1%–10%"], ["Sell fee", "Default 1%; choose 1%–10%"], ["Increment", "1 percentage point"], ["Changes after creation", "Not allowed"], ["Fee asset", "HYPE"], ["Extra terminal trading fee", "Official Stands pools: none; external aggregation service fee: 1%"], ["Ordinary token transfers", "No transfer tax"], ["Network gas", "Calculated and displayed separately"],
    ]),
    p("买入时，先从用于本次交易的 HYPE 中收取买入费，再用剩余金额兑换代币。卖出时，按扣费前的 HYPE 所得计算卖出费，再向钱包支付净额。", "On a buy, the buy fee is taken from the HYPE committed to the trade, and the rest buys tokens. On a sale, the sell fee is calculated on gross HYPE proceeds, and the wallet receives the net amount."),
    p("页面显示的买卖费率是官方池对应方向的合计交易费。确认前可以查看预计收到、手续费、价格影响、滑点和最低收到数量。实际成交和到账以链上执行结果为准。", "The displayed buy or sell rate is the total trading fee for that direction in the official pool. Before confirming, review estimated receipt, fees, price impact, slippage and minimum receipt. Actual execution and arrival follow the on-chain result."),
    p("**平台币自身买入费、卖出费均为 0，Gas 另计。**", "**The platform token has 0 buy and sell fees. Gas is separate.**"),
    p("兼容同一官方池的外部终端仍执行该池规则；另建交易池不会自动继承 Stands 手续费和分账。实际卖出所得取决于流动性、金额、费用和价格影响。", "External terminals compatible with the same official pool still apply its rules. Other pools do not automatically inherit Stands fees or allocations. Sale proceeds depend on liquidity, amount, fees and price impact."),
    sub("外部代币交易服务费", "External-token trading service fees"),
    p("行情页可以收录其他 Elysium 发射台的代币。发行来源与当前交易场所分别展示；只有完成报价、授权、买卖及记录适配的路径才开放交易。", "Markets may list tokens from other Elysium launchpads. Launch source and current trading venue are shown separately. Trading opens only after quotes, approvals, buys, sells and receipt queries are integrated."),
    p("通过 Stands 买入或卖出其他平台发行的代币，每笔成功交易额外收取 **1% Stands 服务费**，以 HYPE 结算。原交易池费用、Hook 费用或代币转账税继续按原协议执行，网络 Gas 另计。外部币沿用其原有供应量、发行规则和交易限制，不套用 Stands 的 10 亿初始供应或 60 HYPE 初始 FDV。", "Each successful buy or sale of another platform’s token through Stands incurs an additional **1% Stands service fee**, settled in HYPE. Original pool fees, Hook fees and token transfer taxes still follow the original protocol. Network gas is separate. External tokens retain their own supply, issuance rules and limits; Stands’ 1 billion initial supply and 60 HYPE initial FDV do not apply."),
    p("买入按实际用于本次买入的 HYPE 支付额计费，不含 Gas 或未使用退款；先扣除 Stands 服务费，再将余额交由原协议兑换。卖出按原协议实际返回、尚未扣除 Stands 服务费的 HYPE 计费，扣除服务费后向用户支付净额。", "Buys are charged on HYPE actually used for the purchase, excluding gas and unused refunds. The Stands fee is deducted first, then the remainder goes to the original protocol. Sales are charged on HYPE actually returned by the original protocol before the Stands fee; the user receives the net amount after deduction."),
    p("Stands 实际收取的服务费中，**20% 进入平台币回购销毁资金池，80% 进入平台收入钱包**。该分配不涉及本站发币者或站台对象，也不适用 7 天站台期限。回购份额成交后归集，实际买入和销毁按回购策略执行。", "Of the Stands service fee actually collected, **20% goes to the platform-token buyback-and-burn fund and 80% to the platform revenue wallet**. This does not allocate anything to Stands creators or endorsers, and has no 7-day endorsement window. The buyback share is collected after execution; actual purchases and burns follow the buyback policy."),
    p("例如买入支付 100 HYPE，Stands 服务费为 1 HYPE，其中 0.2 HYPE 进入回购资金池、0.8 HYPE 进入平台收入钱包；剩余 99 HYPE 进入原协议交易路径，并继续适用原协议费用。卖出经原协议返回 100 HYPE，则收取 1 HYPE 服务费，用户收到 99 HYPE，Gas 另计。", "For a 100 HYPE buy, the Stands fee is 1 HYPE: 0.2 HYPE goes to the buyback fund and 0.8 HYPE to platform revenue. The remaining 99 HYPE follows the original protocol’s trading route and fees. If a sale returns 100 HYPE from the original protocol, the Stands fee is 1 HYPE and the user receives 99 HYPE. Gas is separate."),
    p("同一笔用户交易只收一次 Stands 服务费，不因多跳或拆分路径重复收取；失败或未成交部分不收取服务费。确认前可查看原协议费用、Stands 服务费、Gas 及扣除费用后的预计和最低到账。", "A user execution is charged the Stands fee once, without duplicate fees for multi-hop or split routes. Failed or unfilled portions incur no service fee. Before confirming, review original protocol fees, the Stands fee, gas, and estimated and minimum net receipts after applicable fees."),
    p("本站发行币继续按发行时费率和站台规则分账，不叠加外部币服务费；本站平台币自身买卖费保持为 0。Bridge 的 Stands 服务费保持为 0，实际桥费与 Gas 另计。外部服务费只按成功执行且实际收取的金额统计，不能用全市场成交额乘 1% 估算。未知金额显示缺失状态，查询确认无记录时才显示 0。", "Stands-issued tokens retain their launch-time fees and endorsement allocations, without this external service fee. The Stands platform token retains 0 buy and sell fees. Stands’ Bridge service fee remains 0, with actual bridge fees and gas separate. External service fees count only successful executions with actual fees collected, never total market volume multiplied by 1%. Unknown amounts show a missing state; 0 is shown only after a query confirms no records."),
  ]},
  { title: ["开盘前 60 秒限制", "The first 60 seconds"], blocks: [
    p("从官方池创建成功开始，前 60 秒执行累计买入限制：", "For 60 seconds after successful official-pool creation, cumulative buy limits apply:"),
    list([
      "创建者在创建时的指定首买，不设平台金额或供应占比上限，实际成交受流动性和滑点条件约束。业务币首买仍支付对应买入费。",
      "其他钱包累计买入最多为初始供应量的 1%，即 **10,000,000 枚**。",
      "创建者在指定首买之外的追加买入，适用同样的 1% 累计额度；已豁免首买不占此额度。",
      "拆单、卖出或转出不会重置累计买入额度。",
      "卖出正常开放；60 秒结束后解除上述买入限额。",
    ], [
      "The creator’s designated buy within creation has no platform amount or supply-percentage cap. Execution remains subject to liquidity and slippage. A business-token initial buy still pays its buy fee.",
      "Other wallets may buy at most 1% of initial supply cumulatively: **10,000,000 tokens**.",
      "Creator follow-up buys share the same 1% cumulative cap. The exempt initial buy does not consume that allowance.",
      "Splitting orders, selling or transferring does not reset the cumulative allowance.",
      "Selling remains open. These buy limits end after 60 seconds.",
    ]),
    p("该限制按钱包计算，不是持仓上限，也不是多个关联钱包的合计限制。指定创建首买的豁免不自动适用于其他启动买入。", "This is a per-wallet buy limit, not a holdings cap or a combined limit across related wallets. The designated creation-buy exemption does not automatically extend to other opening buys."),
    p("详情页披露创建交易内的买入金额、数量、收币地址、供应占比及相关当前持仓，供交易者核对。", "The detail page discloses the creation transaction’s buy amount, quantity, receiving address, supply share and related current holdings for traders to review."),
  ]},
  { title: ["手续费如何分配", "How fees are allocated"], blocks: [
    p("下表比例均以**实际收取的交易手续费**为基数。本站发行币在所有模式和站台状态下，平台运营份额固定为其手续费的 30%。", "All percentages below apply to **actual trading fees collected**. Platform operations receive a fixed 30% of Stands-issued business-token fees across modes and endorsement states."),
    table(["情况", "发币者", "站台对象", "平台运营", "平台币回购销毁"], ["Case", "Creator", "Endorser", "Operations", "Platform-token buyback & burn"], [
      ["自主发行", "10%", "不适用", "30%", "60%"], ["邀请模式，本人已站台", "5%", "45%", "30%", "20%"], ["超时后仍未站台", "5%", "0%", "30%", "65%"],
    ], [
      ["Self-launch", "10%", "Not applicable", "30%", "60%"], ["Invitation, endorsed", "5%", "45%", "30%", "20%"], ["Expired, not endorsed", "5%", "0%", "30%", "65%"],
    ]),
    p("邀请模式仍在 7 天窗口、本人尚未确认时，45% 暂存为待认领奖励。其归属按下一节的期限规则确定，暂存期间不能领取或提前用于回购。", "During an invitation’s 7-day window, the unconfirmed 45% is held as an unclaimed reward. Ownership follows the deadline rules in the next section. Held rewards cannot be withdrawn or used early for buybacks."),
    sub("分账示例", "Allocation example"),
    p("买入支付 100 HYPE、买入费率为 1% 时，实际手续费为 1 HYPE，其余 99 HYPE 用于兑换代币。网络 Gas 另计。", "A 100 HYPE buy with a 1% fee collects 1 HYPE in fees and uses the other 99 HYPE to buy tokens. Network gas is separate."),
    table(["情况", "发币者", "站台对象", "平台运营", "回购销毁"], ["Case", "Creator", "Endorser", "Operations", "Buyback & burn"], [
      ["自主发行", "0.10 HYPE", "—", "0.30 HYPE", "0.60 HYPE"], ["邀请模式，本人已站台", "0.05 HYPE", "0.45 HYPE", "0.30 HYPE", "0.20 HYPE"], ["超时后仍未站台", "0.05 HYPE", "0 HYPE", "0.30 HYPE", "0.65 HYPE"],
    ], [
      ["Self-launch", "0.10 HYPE", "—", "0.30 HYPE", "0.60 HYPE"], ["Invitation, endorsed", "0.05 HYPE", "0.45 HYPE", "0.30 HYPE", "0.20 HYPE"], ["Expired, not endorsed", "0.05 HYPE", "0 HYPE", "0.30 HYPE", "0.65 HYPE"],
    ]),
    p("允许创建者选择自己作为站台对象，但仍需完成相同的 X 验证和逐币确认。确认后，发币者与本人两项合计为手续费的 **50%**。", "Creators may invite themselves, but must complete the same X verification and per-token confirmation. Once confirmed, their creator and endorser shares total **50%** of fees."),
    p("平台币自身交易费为 0，不产生上述分账。", "The platform token’s own trading fee is 0, so its trades do not produce these allocations."),
  ]},
  { title: ["站台期限与奖励归属", "Endorsement deadlines and reward ownership"], blocks: [
    p("邀请模式的站台期限为 **7 天，即 168 小时**，从官方池创建成功开始计算。登录、查看、分享、交易或跨链均不重置期限。", "The invitation window is **7 days, or 168 hours**, starting at successful official-pool creation. Login, views, sharing, trading and bridging do not reset it."),
    p("是否及时完成站台，以确认站台操作在 Elysium 上的实际执行时间为准。截止前点击，但在截止时刻或之后才执行成功，按超时后确认处理。", "Timeliness is determined by the endorsement’s actual execution time on Elysium. Clicking before the deadline but executing at or after it counts as a late endorsement."),
    sub("截止前完成站台", "Endorsing before the deadline"),
    p("此前窗口内暂存的全部 45% 站台奖励归本人，之后每笔交易继续分配 45% 给本人。", "All previously held 45% rewards from the window become the endorser’s income. Each future trade continues to allocate 45% to them."),
    sub("到达截止时刻仍未站台", "Still unconfirmed at the deadline"),
    p("此前累计暂存的 45% 站台奖励全部转入平台币回购资金池。之后新增的 45% 站台份额同样转入回购，持续至本人确认成功。", "All accumulated held 45% rewards move to the platform-token buyback fund. Subsequent 45% shares also go to buybacks until the invitee successfully confirms."),
    p("该阶段回购份额合计为 65%：基础回购 20% 加超时站台份额 45%。发币者仍为 5%，平台运营仍为 30%。", "Buybacks receive 65% during this period: the 20% base share plus the expired 45% endorser share. The creator still receives 5% and operations 30%."),
    sub("超时后完成站台", "Endorsing after expiry"),
    p("从确认成功起，未来交易恢复 5% / 45% / 30% / 20% 分配。此前已经按超时规则转入回购资金池的奖励不追回，即使尚未执行回购，也不重新分配给本人。", "After successful confirmation, future trades return to 5% / 45% / 30% / 20%. Rewards previously moved to the buyback fund cannot be reclaimed or reassigned to the endorser, even if no buyback has executed yet."),
    sub("已归属收入持续保留", "Earned income remains available"),
    p("7 天期限用于判断是否及时完成站台。本人及发币者已经取得的收入，不因未及时领取而过期。", "The 7-day window determines whether endorsement was timely. Income already earned by an endorser or creator does not expire because it was not withdrawn."),
    p("超时不自动切换为自主发行，不更换被邀请人，也不停止交易。零收入时也可以确认站台。", "Expiry does not switch a token to self-launch, replace the invitee or stop trading. A token with zero income can still be endorsed."),
  ]},
  { title: ["确认站台与领取收入", "Confirming endorsement and withdrawing income"], blocks: [
    p("如果你是被邀请人，可从代币详情或个人中心进入确认流程：", "If you are the invitee, start confirmation from token details or My Stands:"),
    list(["使用指定 X 账号登录并完成身份验证。", "核对当前代币、发币者、首买、费率、奖励及截止状态。", "绑定收款钱包，完成钱包确认。", "明确点击「确认站台并认领」，等待链上执行成功。", "查看已归属收入，并按需领取到钱包。"], ["Log in with the designated X account and verify your identity.", "Review this token, creator, initial buy, fees, rewards and deadline status.", "Bind a payout wallet and complete wallet confirmation.", "Explicitly choose “Confirm endorsement & claim” and wait for successful on-chain execution.", "View earned income and withdraw it to your wallet when needed."], true),
    p("三个动作分别处理：", "These are three separate actions:"),
    table(["动作", "作用"], ["Action", "Purpose"], [
      ["确认站台并认领", "明确支持当前币，按期限规则确定站台份额归属"], ["领取收入", "将已经归属的 HYPE 从金库领取到 Elysium 钱包"], ["跨链提现", "将钱包中的 HYPE 转回 HyperEVM，按桥规则完成等待或领取"],
    ], [
      ["Confirm endorsement & claim", "Explicitly support this token and determine ownership of the endorser share under the deadline rules."], ["Withdraw income", "Move earned HYPE from the vault to an Elysium wallet."], ["Bridge withdrawal", "Move wallet HYPE back to HyperEVM, following the bridge’s waiting and claim rules."],
    ]),
    p("收入记录区分以下金额：", "Income records distinguish these amounts:"),
    list(["**待认领站台奖励：**窗口内暂存，须及时确认才归本人。", "**累计已归属收入：**已经属于本人或发币者的收入，包括已领取和未领取部分。", "**可领取：**已归属、尚未转入钱包的金额。", "**已领取：**已经完成转账的金额。", "**超时转入回购：**按超时规则转入平台币回购资金池的站台份额。"], ["**Unclaimed endorser reward:** held during the window and earned only through timely confirmation.", "**Total earned income:** income belonging to the endorser or creator, including withdrawn and unwithdrawn amounts.", "**Available to withdraw:** earned amounts not yet transferred to a wallet.", "**Withdrawn:** amounts whose transfers have completed.", "**Routed to buyback after expiry:** endorser shares moved to the platform-token buyback fund under expiry rules."]),
    p("发币者可独立领取自己的份额，无需等待本人站台。自主发行创建者领取 10%；邀请模式发币者领取 5%。", "Creators can withdraw their own share independently, without waiting for endorsement: 10% for self-launches and 5% for invitation-mode launches."),
    p("本人按币分别确认和查询收入。修改本人收款钱包，需要重新验证 X 身份并由新钱包确认，已经完成的转账不随之改变。", "Endorsers confirm and check income separately for each token. Changing the payout wallet requires X reverification and confirmation by the new wallet. Completed transfers remain unchanged."),
  ]},
  { title: ["平台币与回购销毁", "The platform token, buybacks and burns"], blocks: [
    p("平台币通过独立官方池发行和交易，发行规则如下：", "The platform token launches and trades in its own official pool under these rules:"),
    table(["项目", "规则"], ["Item", "Rule"], [
      ["初始总量", "10 亿枚，一次发行，不再增发"], ["初始分配", "100% 用于官方池单边代币流动性，必要舍入尾数单独披露"], ["初始 HYPE", "不预存，首买前储备为 0"], ["团队、投资人、社区、生态及金库预留", "均为 0"], ["首买前初始化 FDV", "60 HYPE"], ["初始化单价", "0.00000006 HYPE／枚"], ["买入费与卖出费", "均为 0，Gas 另计"], ["官方 LP 本金", "锁定"], ["预留释放", "无预留份额，无对应解锁计划"],
    ], [
      ["Initial supply", "1 billion tokens, issued once with no further minting"], ["Initial allocation", "100% to token-only liquidity in the official pool. Any necessary rounding remainder is disclosed separately."], ["Initial HYPE", "No initial deposit; reserve is 0 before the first buy"], ["Team, investor, community, ecosystem and treasury reserves", "All 0"], ["Pre-buy initial FDV", "60 HYPE"], ["Initial unit price", "0.00000006 HYPE per token"], ["Buy and sell fees", "Both 0; gas is separate"], ["Official LP principal", "Locked"], ["Reserve vesting", "No reserved allocation and no related unlock schedule"],
    ]),
    p("100% 初始入池表示供应分配，不代表全部代币已经由公众持有。团队如需持币，应通过市场购买或已有持有人的转让取得；启动买入与持仓单独披露。", "100% initial pool allocation describes supply allocation; it does not mean the public already holds every token. Any team holdings must come from market buys or transfers from existing holders. Opening buys and holdings are disclosed separately."),
    p("回购资金有四类来源：本站自主发行手续费的 60%、邀请模式手续费的基础 20%、按超时规则转入的 45% 站台份额，以及外部交易实际服务费的 20%。外部服务费的其余 80% 进入平台收入钱包。各比例以对应实际手续费或服务费为分母，按实际 HYPE 金额计算来源占比；平台收入与回购资金分别核算。", "Buyback funding has four sources: 60% of Stands self-launch fees, the 20% invitation-mode base share, expired 45% endorser shares, and 20% of actual external trading service fees. The remaining 80% of external service fees goes to platform revenue. Each percentage uses its corresponding actual trading or service fee as the denominator. Source shares use actual HYPE amounts; platform revenue and buyback funds are accounted for separately."),
    p("回购按批次通过指定平台币官方池执行，所得平台币销毁。归集资金、实际回购花费和实际销毁分别统计；执行费用如从回购预算中支付，单独列明。执行失败或暂不具备条件时，资金保留为待回购，不转作平台运营收入。", "Buybacks execute in batches through the designated official platform-token pool, and purchased tokens are burned. Collected funds, actual buyback spending and actual burns are tracked separately. Execution costs paid from the buyback budget are itemized. Failed or unavailable execution leaves funds pending; they do not become operations income."),
    p("平台币页面公开资金来源、待回购余额、回购及销毁记录。持有平台币不自动获得手续费分红；首版无质押分红，也不设置平台币持仓使用门槛。回购销毁不构成币价或收益保证。", "The platform-token page publishes funding sources, pending balances, buybacks and burns. Holding the token does not automatically earn fee dividends. The first version has no staking dividends or token-holding access threshold. Buybacks and burns do not guarantee a price or return."),
  ]},
  { title: ["跨链充值与提现", "Bridge deposits and withdrawals"], blocks: [
    p("Bridge 支持 HYPE 在 HyperEVM 与 Elysium 之间双向转移，使用连接钱包的同一地址接收。首版不支持平台币、业务代币或其他资产跨链。", "Bridge supports HYPE transfers in both directions between HyperEVM and Elysium, received at the same connected wallet address. The first version does not bridge the platform token, business tokens or other assets."),
    table(["操作", "方向"], ["Action", "Direction"], [["充值", "HyperEVM → Elysium"], ["提现", "Elysium → HyperEVM"]], [["Deposit", "HyperEVM → Elysium"], ["Withdraw", "Elysium → HyperEVM"]]),
    p("充值实际到账 Elysium 钱包后，可以继续创建或交易；后续操作由你重新确认。收入仍在金库时，先领取到钱包；持有代币时，先自行卖出取得 HYPE，再发起跨链提现。", "After HYPE actually arrives in your Elysium wallet, you may continue creating or trading, with a fresh confirmation. Claim vault income to your wallet first. If you hold tokens, sell them yourself for HYPE before starting a bridge withdrawal."),
    p("Stands Bridge 服务费为 0，实际桥服务费和网络 Gas 单独展示。确认提现前，可以查看预计等待期、后续是否需要领取及相应费用。领取资格以桥的实际状态为准。", "Stands charges 0 bridge service fee. Actual bridge fees and network gas are shown separately. Before withdrawing, review the expected wait, whether a later claim is required and related costs. Claim eligibility follows the bridge’s actual state."),
    p("来源链交易确认后，仍需等待跨链处理；目标链实际到账后才显示完成。刷新或重新连接钱包可以恢复记录。领取失败时，按原提现记录继续处理，不重复发起同一提现。", "Source-chain confirmation is followed by bridge processing. Completion is shown only after actual destination-chain arrival. Records recover after refresh or wallet reconnection. If a claim fails, continue from the original withdrawal record instead of starting a duplicate withdrawal."),
    p("跨链金额不计入代币成交额，不收取业务币买卖费，不参与手续费分账或回购，也不占开盘买入额度。跨链等待不重置站台期限，不改变已经归属的收入。", "Bridged amounts do not count toward token trading volume, incur business-token buy or sell fees, participate in allocations or buybacks, or consume opening buy allowance. Waiting for a bridge does not reset endorsement deadlines or change earned income."),
  ]},
  { title: ["异常情况", "Exceptions and failures"], blocks: [
    table(["情况", "处理规则"], ["Situation", "Handling"], [
      ["X 账号无法识别", "邀请模式需先核对有效账号，再创建"], ["被邀请人尚未注册", "可以正常创建，站台期限照常开始"], ["登录其他 X 账号", "不能替代指定本人确认站台"], ["仅登录、查看或分享", "保持未确认状态，不重置期限"], ["同一对象收到多个邀请", "每个币分别查看、分别确认"], ["创建或交易未成功执行", "不计为成功发行或成交，已发生 Gas 按网络实际规则处理"], ["已提交但 Elysium 尚未执行", "保持处理中，以实际执行结果确认"], ["数据或跨链状态尚未确认", "显示同步中或待核对，保留已有交易信息"], ["内容被限制展示", "不改变链上代币、对象、收入归属或奖励期限"],
    ], [
      ["X account cannot be recognized", "Verify a valid account before creating an invitation-mode token."], ["Invitee has not registered", "Creation proceeds normally and the endorsement clock starts."], ["A different X account logs in", "It cannot confirm on behalf of the designated invitee."], ["Login, viewing or sharing only", "Endorsement remains unconfirmed and the deadline is unchanged."], ["One person receives multiple invitations", "Review and confirm each token separately."], ["Creation or trade does not execute successfully", "It does not count as a successful launch or trade. Any gas spent follows the network’s actual rules."], ["Submitted but not yet executed on Elysium", "Keep it processing until the actual execution result is known."], ["Data or bridge state is unconfirmed", "Show syncing or pending verification and retain existing transaction information."], ["Content visibility is restricted", "On-chain tokens, invitees, income ownership and deadlines remain unchanged."],
    ]),
    p("跨链异常、重试领取和问题处理按实际桥规则进行，可从原记录继续查询进度。", "Bridge errors, claim retries and troubleshooting follow the actual bridge’s rules. Continue checking progress from the original record."),
  ]},
  { title: ["数据核对与规则版本", "Data checks and rule versions"], blocks: [
    p("你可以在对应页面核对：", "Check the following on the corresponding pages:"),
    list(["**代币详情：**创建者、站台对象、发行模式、固定费率、合约和官方池、初始 FDV、首买、LP 与持仓信息。", "**个人中心：**邀请、确认状态、收入归属、可领取和领取记录。", "**平台币页面：**实际业务手续费、回购来源、待回购余额、执行和销毁记录。", "**跨链页面：**转移方向、金额、两端交易、当前阶段及后续操作。"], ["**Token details:** creator, endorser, launch mode, fixed fees, contract and official pool, initial FDV, initial buy, LP and holdings.", "**My Stands:** invitations, confirmation status, income ownership, available amounts and withdrawal records.", "**Platform token:** actual business-token fees, buyback sources, pending balances, execution and burn records.", "**Bridge:** direction, amount, transactions on both chains, current stage and next actions."]),
    p("普通钱包持仓、官方池库存与销毁地址分别统计。地址数量不直接代表独立持有人数量；当前可认领奖励也与历史累计金额分开展示。", "Ordinary wallet holdings, official-pool inventory and burn addresses are tracked separately. Address counts do not directly equal unique holders. Currently claimable rewards are displayed separately from historical totals."),
    p("已发行代币的模式、对象、费率、分账及 LP 本金锁定规则保持固定。未来版本会单独说明适用范围和生效信息，相关操作以当前代币的规则为准。", "An issued token’s mode, designated endorser, fees, allocations and LP-principal lock rules remain fixed. Future versions will state their scope and effective information separately. Each operation follows that token’s own rules."),
  ]},
];
