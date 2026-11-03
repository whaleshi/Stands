# How it works

Updated: November 3, 2026

Stands is a social token launchpad on Elysium. Create a token independently or invite a designated X user to publicly endorse it. Once the invitee confirms each token, they earn trading fee income under these rules.

These rules cover official Stands launches and trading in official pools. Platform-token fees and uses are explained separately. Each feature’s availability is shown on its corresponding page.

| Key rule | Details |
| --- | --- |
| Initial supply | 1 billion tokens per launch, with no further minting |
| Initial valuation | Pre-buy initial FDV is 60 HYPE |
| Opening limit | During the first 60 seconds, capped wallets may buy 1% cumulatively. The creator’s designated launch buy is exempt. |
| Endorsement window | Invitees must endorse within 7 days to receive rewards held during the window. |

## 1 What endorsement means

Endorsement means the person recognizes this token and is willing to support and promote it publicly. It does not promise a token price or impose an obligation to operate the project continuously.

Being named as an endorser only means that person was invited for this token. It does not mean they launched, viewed or approved it. The page shows “Endorsed” only after the designated X user verifies their identity, confirms their wallet and explicitly confirms this token.

A person may receive invitations for multiple tokens. Each token requires separate confirmation; confirming one does not endorse any other.

Stands does not require a number of posts or make public posting a condition of endorsement or income withdrawal. Users choose whether to share; Stands does not automatically post on their behalf.

## 2 Participating and creating a token

Browsing does not require login. Creating tokens, trading, withdrawing income to a wallet and bridging require a connected wallet. Confirming an endorsement and managing endorser income require verification of the designated X identity.

Choose one of two modes when creating a token:

| Mode | Selection | Income rules |
| --- | --- | --- |
| Self-launch | No designated endorser | The creator earns 10% of trading fees. No endorsement rewards or 7-day endorsement deadline. |
| Invite an endorser | Designate an X account | The creator earns 5%. The 45% endorser share follows the confirmation and expiry rules. |

Enter a token name and symbol, and select buy and sell fees. An image, description, project X, Telegram, website and initial buy amount are optional. Invitation mode also requires a recognizable endorser X account.

The endorser account identifies the invitee and endorser share. Project X is a displayed social link. Adding a project X link does not change the launch mode or fee allocation.

The mode and designated endorser are fixed after creation and cannot be switched, reassigned or transferred. Renaming an X account does not change its bound identity.

A token may be created before its invitee registers with Stands; the endorsement window starts normally. After creation, invite them using the invitation link and share card. Entering an X account does not mean Stands has sent a direct message.

## 3 Issuance and initial liquidity

| Item | Rule |
| --- | --- |
| Network | Elysium |
| Initial supply | 1,000,000,000 tokens; no further minting or free reserve |
| Pre-buy initial FDV | 60 HYPE |
| Initial unit price | 0.00000006 HYPE per token |
| Initial liquidity | The full supply enters a token-only pool, with no initial HYPE deposit |
| Opening | Pool opens directly after creation; no fundraising or graduation stage |
| Official LP | Launch LP principal is locked. Pool assets change through normal trading. |
| Creation fee | Stands charges 0. Gas and any optional initial buy are separate. |

60 HYPE is the initial valuation. Before the first buy, the pool holds 0 HYPE; subsequent buys form its actual HYPE reserve. Initial valuation is neither pre-funded liquidity nor a minimum redemption amount.

If creation includes an initial buy, the detail page retains “Initial FDV 60 HYPE” and shows the price and FDV after that launch transaction. The first execution follows its own quote.

Stands calculates FDV using initial issuance: the current official-pool price multiplied by the original 1 billion tokens. Platform-token burns and remaining supply are shown separately.

## 4 Trading and fees

Business tokens and the platform token trade through their respective official Stands V4 pools on Elysium. Trading does not wait for endorsement, graduation or a HyperCore listing.

The creator selects business-token buy and sell fees independently at creation:

| Fee | Rule |
| --- | --- |
| Buy fee | Default 1%; choose 1%–10% |
| Sell fee | Default 1%; choose 1%–10% |
| Increment | 1 percentage point |
| Changes after creation | Not allowed |
| Fee asset | HYPE |
| Extra terminal trading fee | None |
| Ordinary token transfers | No transfer tax |
| Network gas | Calculated and displayed separately |

On a buy, the buy fee is taken from the HYPE committed to the trade, and the rest buys tokens. On a sale, the sell fee is calculated on gross HYPE proceeds, and the wallet receives the net amount.

The displayed buy or sell rate is the total trading fee for that direction in the official pool. Before confirming, review estimated receipt, fees, price impact, slippage and minimum receipt. Actual execution and arrival follow the on-chain result.

**The platform token has 0 buy and sell fees. Gas is separate.**

External terminals compatible with the same official pool still apply its rules. Other pools do not automatically inherit Stands fees or allocations. Sale proceeds depend on liquidity, amount, fees and price impact.

## 5 The first 60 seconds

For 60 seconds after successful official-pool creation, cumulative buy limits apply:

- The creator’s designated buy within creation has no platform amount or supply-percentage cap. Execution remains subject to liquidity and slippage. A business-token initial buy still pays its buy fee.
- Other wallets may buy at most 1% of initial supply cumulatively: **10,000,000 tokens**.
- Creator follow-up buys share the same 1% cumulative cap. The exempt initial buy does not consume that allowance.
- Splitting orders, selling or transferring does not reset the cumulative allowance.
- Selling remains open. These buy limits end after 60 seconds.

This is a per-wallet buy limit, not a holdings cap or a combined limit across related wallets. The designated creation-buy exemption does not automatically extend to other opening buys.

The detail page discloses the creation transaction’s buy amount, quantity, receiving address, supply share and related current holdings for traders to review.

## 6 How fees are allocated

All percentages below apply to **actual trading fees collected**. Operations receive a fixed 30% across every business-token mode and endorsement status.

| Case | Creator | Endorser | Operations | Platform-token buyback & burn |
| --- | --- | --- | --- | --- |
| Self-launch | 10% | Not applicable | 30% | 60% |
| Invitation, endorsed | 5% | 45% | 30% | 20% |
| Expired, not endorsed | 5% | 0% | 30% | 65% |

During an invitation’s 7-day window, the unconfirmed 45% is held as an unclaimed reward. Ownership follows the deadline rules in the next section. Held rewards cannot be withdrawn or used early for buybacks.

**Allocation example**

A 100 HYPE buy with a 1% fee collects 1 HYPE in fees and uses the other 99 HYPE to buy tokens. Network gas is separate.

| Case | Creator | Endorser | Operations | Buyback & burn |
| --- | --- | --- | --- | --- |
| Self-launch | 0.10 HYPE | — | 0.30 HYPE | 0.60 HYPE |
| Invitation, endorsed | 0.05 HYPE | 0.45 HYPE | 0.30 HYPE | 0.20 HYPE |
| Expired, not endorsed | 0.05 HYPE | 0 HYPE | 0.30 HYPE | 0.65 HYPE |

Creators may invite themselves, but must complete the same X verification and per-token confirmation. Once confirmed, their creator and endorser shares total **50%** of fees.

The platform token’s own trading fee is 0, so its trades do not produce these allocations.

## 7 Endorsement deadlines and reward ownership

The invitation window is **7 days, or 168 hours**, starting at successful official-pool creation. Login, views, sharing, trading and bridging do not reset it.

Timeliness is determined by the endorsement’s actual execution time on Elysium. Clicking before the deadline but executing at or after it counts as a late endorsement.

**Endorsing before the deadline**

All previously held 45% rewards from the window become the endorser’s income. Each future trade continues to allocate 45% to them.

**Still unconfirmed at the deadline**

All accumulated held 45% rewards move to the platform-token buyback fund. Subsequent 45% shares also go to buybacks until the invitee successfully confirms.

Buybacks receive 65% during this period: the 20% base share plus the expired 45% endorser share. The creator still receives 5% and operations 30%.

**Endorsing after expiry**

After successful confirmation, future trades return to 5% / 45% / 30% / 20%. Rewards previously moved to the buyback fund cannot be reclaimed or reassigned to the endorser, even if no buyback has executed yet.

**Earned income remains available**

The 7-day window determines whether endorsement was timely. Income already earned by an endorser or creator does not expire because it was not withdrawn.

Expiry does not switch a token to self-launch, replace the invitee or stop trading. A token with zero income can still be endorsed.

## 8 Confirming endorsement and withdrawing income

If you are the invitee, start confirmation from token details or My Stands:

1. Log in with the designated X account and verify your identity.
2. Review this token, creator, initial buy, fees, rewards and deadline status.
3. Bind a payout wallet and complete wallet confirmation.
4. Explicitly choose “Confirm endorsement & claim” and wait for successful on-chain execution.
5. View earned income and withdraw it to your wallet when needed.

These are three separate actions:

| Action | Purpose |
| --- | --- |
| Confirm endorsement & claim | Explicitly support this token and determine ownership of the endorser share under the deadline rules. |
| Withdraw income | Move earned HYPE from the vault to an Elysium wallet. |
| Bridge withdrawal | Move wallet HYPE back to HyperEVM, following the bridge’s waiting and claim rules. |

Income records distinguish these amounts:

- **Unclaimed endorser reward:** held during the window and earned only through timely confirmation.
- **Total earned income:** income belonging to the endorser or creator, including withdrawn and unwithdrawn amounts.
- **Available to withdraw:** earned amounts not yet transferred to a wallet.
- **Withdrawn:** amounts whose transfers have completed.
- **Routed to buyback after expiry:** endorser shares moved to the platform-token buyback fund under expiry rules.

Creators can withdraw their own share independently, without waiting for endorsement: 10% for self-launches and 5% for invitation-mode launches.

Endorsers confirm and check income separately for each token. Changing the payout wallet requires X reverification and confirmation by the new wallet. Completed transfers remain unchanged.

## 9 The platform token, buybacks and burns

The platform token launches and trades in its own official pool under these rules:

| Item | Rule |
| --- | --- |
| Initial supply | 1 billion tokens, issued once with no further minting |
| Initial allocation | 100% to token-only liquidity in the official pool. Any necessary rounding remainder is disclosed separately. |
| Initial HYPE | No initial deposit; reserve is 0 before the first buy |
| Team, investor, community, ecosystem and treasury reserves | All 0 |
| Pre-buy initial FDV | 60 HYPE |
| Initial unit price | 0.00000006 HYPE per token |
| Buy and sell fees | Both 0; gas is separate |
| Official LP principal | Locked |
| Reserve vesting | No reserved allocation and no related unlock schedule |

100% initial pool allocation describes supply allocation; it does not mean the public already holds every token. Any team holdings must come from market buys or transfers from existing holders. Opening buys and holdings are disclosed separately.

Buyback funding comes from actual business-token fees: 60% for self-launches, a 20% invitation-mode base share, and endorser shares routed under expiry rules. Operations and buyback funds are accounted for separately.

Buybacks execute in batches through the designated official platform-token pool, and purchased tokens are burned. Collected funds, actual buyback spending and actual burns are tracked separately. Execution costs paid from the buyback budget are itemized. Failed or unavailable execution leaves funds pending; they do not become operations income.

The platform-token page publishes funding sources, pending balances, buybacks and burns. Holding the token does not automatically earn fee dividends. The first version has no staking dividends or token-holding access threshold. Buybacks and burns do not guarantee a price or return.

## 10 Bridge deposits and withdrawals

Bridge supports HYPE transfers in both directions between HyperEVM and Elysium, received at the same connected wallet address. The first version does not bridge the platform token, business tokens or other assets.

| Action | Direction |
| --- | --- |
| Deposit | HyperEVM → Elysium |
| Withdraw | Elysium → HyperEVM |

After HYPE actually arrives in your Elysium wallet, you may continue creating or trading, with a fresh confirmation. Claim vault income to your wallet first. If you hold tokens, sell them yourself for HYPE before starting a bridge withdrawal.

Stands charges 0 bridge service fee. Actual bridge fees and network gas are shown separately. Before withdrawing, review the expected wait, whether a later claim is required and related costs. Claim eligibility follows the bridge’s actual state.

Source-chain confirmation is followed by bridge processing. Completion is shown only after actual destination-chain arrival. Records recover after refresh or wallet reconnection. If a claim fails, continue from the original withdrawal record instead of starting a duplicate withdrawal.

Bridged amounts do not count toward token trading volume, incur business-token buy or sell fees, participate in allocations or buybacks, or consume opening buy allowance. Waiting for a bridge does not reset endorsement deadlines or change earned income.

## 11 Exceptions and failures

| Situation | Handling |
| --- | --- |
| X account cannot be recognized | Verify a valid account before creating an invitation-mode token. |
| Invitee has not registered | Creation proceeds normally and the endorsement clock starts. |
| A different X account logs in | It cannot confirm on behalf of the designated invitee. |
| Login, viewing or sharing only | Endorsement remains unconfirmed and the deadline is unchanged. |
| One person receives multiple invitations | Review and confirm each token separately. |
| Creation or trade does not execute successfully | It does not count as a successful launch or trade. Any gas spent follows the network’s actual rules. |
| Submitted but not yet executed on Elysium | Keep it processing until the actual execution result is known. |
| Data or bridge state is unconfirmed | Show syncing or pending verification and retain existing transaction information. |
| Content visibility is restricted | On-chain tokens, invitees, income ownership and deadlines remain unchanged. |

Bridge errors, claim retries and troubleshooting follow the actual bridge’s rules. Continue checking progress from the original record.

## 12 Data checks and rule versions

Check the following on the corresponding pages:

- **Token details:** creator, endorser, launch mode, fixed fees, contract and official pool, initial FDV, initial buy, LP and holdings.
- **My Stands:** invitations, confirmation status, income ownership, available amounts and withdrawal records.
- **Platform token:** actual business-token fees, buyback sources, pending balances, execution and burn records.
- **Bridge:** direction, amount, transactions on both chains, current stage and next actions.

Ordinary wallet holdings, official-pool inventory and burn addresses are tracked separately. Address counts do not directly equal unique holders. Currently claimable rewards are displayed separately from historical totals.

An issued token’s mode, designated endorser, fees, allocations and LP-principal lock rules remain fixed. Future versions will state their scope and effective information separately. Each operation follows that token’s own rules.
