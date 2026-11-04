# Boxa native HYPE trading

The Markets list checks the exact Boxa pool ID and only includes pools that settle
the user trade in HYPE, are authorized and have active liquidity. A row opens Stands buy/sell;
the trade is simulated again before the wallet can submit it.

Without a `boxaHypeAdapter` entry in `contracts/elysium.json`, the app uses the
existing adapter and lists only tokens individually enabled there. The new
`StandsBoxaHypeAdapter` supports Boxa's original native V4 pools, its native V4 pair router, its
official Universal Router V4 pools, and the registered legacy V3 pools that
pair with the official legacy WHYPE wrapper. V3 swaps wrap and unwrap inside
the adapter, so the user pays and receives native HYPE. Each route checks the
official registry and pool; no per-token Stands approval is needed. Other
quote currencies and V3 pools from unverified factories stay excluded. The existing Access, Revenue and
Keeper deployments are reused. Stands' 1% fee is credited in the same swap
transaction.

Release sequence:

1. From the contract checkout's `chain` directory, run
   `BOXA_FORK_RPC=https://rpc.eleos.fun forge test --match-contract BoxaHypeForkTest`.
   This uses Elysium block 525336 to buy and sell BOXA, KQATOR, ARTERY and GOTEM.
   KNTQU is rejected because its pool is quoted in another asset.
2. Deploy `src/StandsBoxaHypeAdapter.sol:StandsBoxaHypeAdapter` with the current
   Stands Access address as its sole constructor argument. Verify the deployment's
   `access()` and `revenue()` bindings. Record the deployed runtime bytecode hash
   with `cast keccak "$(cast code "$ADAPTER" --rpc-url "$RPC")"`.
3. Using the current Stands administrator, call
   `setExternalFeeCollector(address,bool)` on Access with the new adapter and
   `true`. Verify `externalFeeCollectors(address)` returns `true`.
4. Set `"boxaHypeAdapter": { "address": "0x…", "codeHash": "0x…" }` in
   `contracts/elysium.json`. Release the API and frontend from the same manifest.
   Verify `/api/markets/boxa` and open an eligible row to check its quote.
