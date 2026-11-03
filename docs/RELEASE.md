# Stands public front end — 2026-11-03

Approved direction: preserve the existing black/white responsive UI, S logo, compact cards, object colors, rounded trays and pill actions. The supplied MVP document governs the product rules. Chinese and English cover all controls, forms, dialogs, rules and errors. User content remains in its original language.

Screen questions:
- Discover: which token should I inspect or trade? Four mode/state filters, accurate reward labels, FDV, fees and volume.
- Create: what am I launching? Immutable mode/target/fees, optional image/description/social links/first buy, final summary.
- Detail: what is this token and what happens if I trade or endorse it? Price, quote, status, deadline, ledger, pool, holdings and first-buy disclosure.
- My Stands: what needs my confirmation and what income can I withdraw? Stable X identity, separate per-token income, creator earnings and payout-wallet management.
- Buyback: where did the funds go? Operations, three buyback sources, pending execution and actual burn totals are separate.

Signature: the original S is the common object for empty/loading/offline/error states. The brand's crowd photograph remains continuous. Color stays on token identity, price data and wallet actions.

Implementation: pure fee/expiry/quote reducers; a versioned atomic browser store; separate views and shared i18n. The data and identity/wallet adapters are local fixtures, as requested. No RPC receipts, X OAuth claims or explorer proofs are fabricated. Platform token parameters stay unannounced because the source plan leaves them undecided.

Acceptance: fee conservation, exact 168-hour boundary, timely and late endorsement, 60-second cumulative cap including creator follow-up buys, no reset by selling, initial-buy-only exemption, independent withdrawals and idempotence; browser walkthroughs at desktop and phone widths in both themes and languages; storage/refresh, failure and cancellation paths. Build and publish to the existing Site without changing its audience.

## Verified release

- TypeScript and production Vite build passed.
- 22 accounting/quote/currency-format cases passed, including exact deadline and opening-cap boundaries.
- Full create, buy, sell, endorsement, wrong-identity, late-endorsement, payout-change, withdrawal, cancellation, persistence, upload and sharing workflows passed.
- 80 screen/width/language/theme combinations passed with no page overflow or untranslated interface copy.
- 20 focused home variants passed for USD metrics, same-size values, the green network marker, a single desktop toolbar row, spacing and custom-menu keyboard/outside/Escape behavior.
- 8 final scroll/theme variants passed: no trade/endorsement overlap, three persistent badge strokes, interrupted hover morph and reduced motion.
- Draft inputs survive language/theme changes and refresh; corrupt stored state stays unavailable rather than appearing as a zero balance.
- Visual inspector: 0 failures at 1440, 1113, 768, 390 and 320 px. The remaining small-text warning covers compact metadata/captions explicitly requested by the user. Main list figures remain 18 px.
- Final changes remove icons from both banner actions, give the secondary action a subtle flat fill, use a rounded blue verification seal following the supplied reference and keep the whole sidebar together when scrolling.

The banner headline stays on one line on PC and H5, with a responsive mobile font size. Modal titles and close buttons remain fixed while only their content scrolls.

Follow-up verification: 20 viewport/language/theme combinations passed for the single-line H5 slogan, independent modal-body scrolling with a fixed title and close button, shortened profile heading, omitted disconnected-wallet placeholder, and the wallet-first X-link toast. Connected-wallet X linking and the long endorsement dialog were also checked.

Bridge is between Discover and Create on desktop and H5. The full HYPE interface follows the supplied Bridge plan, including both directions, the same-address receiver, Stands service fee 0, separate unknown bridge fee/gas/time, a records frame and usage/help. With no bridge adapter configured, transfers and MAX remain disabled, all unqueried values remain unavailable and no transaction/claim records are fabricated. Only unsent direction/amount drafts persist. Actual submission, network switching, quoting, gas reservation, claim eligibility, destination arrival and submitted-record recovery remain adapter integration work before opening.

Create and token-buy panels link into Bridge with a validated same-app return context. Creation metadata and trade amount/slippage survive returning and refreshing; no review or transaction resumes automatically. Bridge does not use X identity or modify token ledgers.

Creation feedback: description/optional captions share one line; the project X label is X; social/fee sublabels are 12 px; independent 1–10% fee fields use custom menus with selected checks, keyboard, outside/Escape dismissal, focus return, bounded scrolling and light/dark surfaces. The verification mark has rounded blue lobes and three persistent white strokes. Chart labels and canvas axes use bundled Manrope through a scoped transform of pinned Liveline 0.0.7.

Final validation: 22 domain cases, all 11 release workflow groups including 80 responsive combinations, and five Bridge/refinement groups including 16 width/language/theme combinations passed. Bridge financial state remained unchanged through connection, direction switches, offline and refresh; menus stayed in the viewport; draft returns require fresh review; actual chart canvas fonts and the badge strokes were checked. Visual inspection at 1440/768/390 px: 0 failures, one small-caption warning; 11–12 px is retained for compact metadata, while input amounts and network names carry the primary task.


## Rules and detail update — 2026-11-03

The full user-supplied rulebook is published in 12 sections in Chinese and English, dated November 3, 2026. It includes all ten tables, the deadline execution boundary, fee examples, the platform-token issuance policy, Bridge boundaries and per-token rule immutability. A contents index scrolls inside the fixed-header tray; wide tables scroll within their own frame. The rulebook is loaded only when opened.

New self-launches store rule version 2026-11-03 and allocate actual fees 10% creator / 30% operations / 60% buyback. Previously saved tokens without that version retain their original 40% / 30% / 30% allocation and ledgers. No existing earnings, withdrawals or mode/fee/identity fields are rewritten. Invitation allocations and exact 168-hour handling remain unchanged. The platform page now shows the specified billion-token, 100%-pool, no-reserve, 60-HYPE, zero-trading-fee policy; its unconfigured identity/contracts and trading state remain unavailable.

Detail prices, chart axes/badges and 24h volume are in USD. Market cap, volume, ordinary holding-address count, top-10 share of initial supply and pool inventory value are calculated from the same fixture quote, pool math and holder index used by the table. Connecting a wallet does not change the census. USD price formatting preserves meaningful tiny-price digits. Execution quotes and gas remain in HYPE. The chart caption uses the actual symbol and buy/sell fees. The bottom section is permanent launch information, with initial-buy/holdings disclosures collapsed inside it.

The reference’s verification seal now has a smaller white check and a brief periodic three-stroke morph. It stops offscreen and respects initial and runtime reduced-motion preferences. The direct Bridge heading is shortened and has no descriptive paragraph or default Discover shortcut; context-specific draft return links remain.

Validation: 24 domain/currency/market cases passed, including legacy/new split conservation and reconciled holder metrics. All 11 release workflow groups and their 80 responsive screen/theme/language combinations passed. Four targeted rule/detail groups passed, including all 12 sections, ten complete bilingual tables, fixed tray controls, actual USD values, persistent loop strokes and runtime reduced motion, plus 16 responsive language/theme combinations. The visual inspector found 0 failures; compact-caption and below-fold warnings reflect the existing information hierarchy and requested detail depth.

Final layout verification at 320/390/768/1113 px passed after reserving room for long USD chart badges and using a 3+2 metric arrangement on narrow detail columns. All metrics stay within their cells. Bridge draft/return and fee-menu regression groups also passed after the rule update.

Follow-up: the Bridge deposit/withdraw selector now fills the desktop card width, with equally sized pill options matching H5. Full-width layout and direction/unavailable behavior were verified at 1440/1033/390 px.

The initial-buy disclosure uses the shared trailing thin chevron with a soft open/close rotation, replacing the native browser triangle while retaining keyboard and screen-reader disclosure behavior.

The entire launch-information panel is now collapsed on initial load and refresh, with a matching trailing chevron. Its data and the nested initial-buy disclosure remain available through native keyboard-accessible expansion.

## Frontend handoff · 2026-11-03

- Dedicated rules route with sticky secondary navigation, preserved back context and three scoped Stageshow illustrations.
- Platform-token market, chart and trade structure, funding sources, records and issuance disclosures. The token remains unissued and market/execution data unavailable until contracts and adapters are supplied.
- Actual 1200×630 PNG export, editable invitation/claimed-share announcements and manual X posting.
- New forms default to Invite. Existing meaningful drafts and explicit self-launch choices persist. All creation hints share typography across PC/H5 and light/dark.
- Bridge network typography aligned in both directions; issuance details collapsed by default.
- Verification: 24 domain cases; 11 browser workflow groups; 80 page/width/language/theme combinations; 5 Bridge/refinement groups plus 16 combinations; 4 rules/detail groups plus 16 combinations; 4 final detail layouts; frontend handoff checks including PNG dimensions and 16 platform combinations. No page errors in the completed suites. Animation layout rehearsals pass with sampling-coverage limits documented alongside the component.
- README includes startup, deployment and backend adapter handoff. Source/build ZIP excludes credentials, personal local storage, Git history, node_modules and internal QA images.
