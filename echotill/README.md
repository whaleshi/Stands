# Echotill frontend

Echotill runs on Next.js and React. The desktop and mobile layouts share English and Simplified Chinese copy. English is the default.

## Run locally

Install with `npm ci` and start development with `npm run dev`. The production commands are `npm run build` and `npm start`. Use `npm run typecheck` to check TypeScript.

Set `NEXT_PUBLIC_REOWN_PROJECT_ID` from `.env.example` in the build environment to enable WalletConnect. The local checkout uses `.env.local`. Wallet metadata uses the current site origin. Configure the production origin in the [Reown Relay allowlist](https://docs.reown.com/cloud/relay#allowlist).

Open Swap and connect an Elysium wallet. The swap button becomes available when the configured Stands pool is open and the rewards vault is bound. Rarity shows the five machine editions and the market supports filtering by edition.

See the [Stands server deployment guide](deploy/README.md) for PM2, GoDaddy DNS and HTTPS.

## Data and integration

The active Elysium deployment and ABIs are in [src/lib/contracts.ts](src/lib/contracts.ts). The server indexes the official pool’s swaps, Stands fee records, and Echotill’s NFT, market and reward events from the launch block. It persists a confirmed block cursor in `chain/cache` and validates the checkpoint against Elysium on resume. Set `ECHOTILL_INDEX_FILE` to place the cache on a persistent volume.

The site refreshes through `/api/market` and `/api/account`. After starting Next.js, run `npm run indexer` to continue indexing when no page is open. Set `ECHOTILL_INDEX_ORIGIN` if the site uses a port other than 4180. Charts use indexed fills. Wallet actions simulate against Elysium before requesting a signature. The rewards ledger shows actual contract balances, with a manual sync when there are unprocessed events.

Market, account and share-card requests have per-process rate limits. Account and share-card work is coalesced and capped, with bounded caches. For per-IP limits, set `ECHOTILL_TRUST_PROXY=1` only when the origin is reachable solely through a trusted proxy that overwrites `X-Real-IP`. In a multi-instance deployment, enforce a shared limit at the proxy as well.

Run `npm run keeper -- --check` for a read-only view of rewards settlement. To settle automatically, run `npm run keeper` as a single supervised background process with a dedicated Elysium signer funded for gas. Set `ECHOTILL_KEEPER_WALLET` to the expected public signer address and provision `ECHOTILL_KEEPER_PRIVATE_KEY` in the worker's private environment. Set `ECHOTILL_KEEPER_STATE_DIR` to a persistent, private directory. The keeper uses the deployment in `src/lib/settlement-deployment.json` and runs independently of the web server.

The keeper checks for work every 20 seconds and confirms funding before processing pending swaps and machine changes in batches. It saves one in-flight transaction to disk for safe retries after a restart. If another transaction consumes that nonce, the keeper waits for confirmation before clearing the journal and checking the vault counters again. The default gas ceiling is `0.001` HYPE per transaction, configurable with `ECHOTILL_KEEPER_MAX_TX_HYPE`.

Set `ECHOTILL_KEEPER_INCOME_WALLET` to enable automatic project income withdrawals. The keeper checks that this address matches the vault's fixed recipient and that its signer is the project administrator. It withdraws any settled project income through the same transaction journal. The production PM2 configuration enables this setting.

The receipt and studio photographs are derived from the supplied Echotill logo and the approved concept. The chart uses [Liveline](https://benji.org/liveline). The menu, direction, and playback icons use the persistent SVG line approach described in [Morphing icons](https://benji.org/morphing-icons-with-claude).
