import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import {
  createPublicClient, createWalletClient, defineChain, encodeFunctionData, formatEther,
  http, isAddress, isAddressEqual, keccak256, parseAbi, parseEther, parseEventLogs, TransactionReceiptNotFoundError,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import deployment from "../src/lib/settlement-deployment.json" with { type: "json" };

const check = process.argv.includes("--check");
const key = process.env.ECHOTILL_KEEPER_PRIVATE_KEY;
if (!check && !/^0x[0-9a-f]{64}$/i.test(key ?? "")) throw new Error("Set ECHOTILL_KEEPER_PRIVATE_KEY for the dedicated signer");
const account = check ? undefined : privateKeyToAccount(key);
delete process.env.ECHOTILL_KEEPER_PRIVATE_KEY;
const expectedSigner = process.env.ECHOTILL_KEEPER_WALLET;
const expectedIncome = process.env.ECHOTILL_KEEPER_INCOME_WALLET;
if (expectedIncome && !isAddress(expectedIncome)) throw new Error("Invalid ECHOTILL_KEEPER_INCOME_WALLET");
if (account && expectedSigner && !isAddressEqual(account.address, expectedSigner)) {
  throw new Error("Keeper signer does not match ECHOTILL_KEEPER_WALLET");
}
const { rewards, hook, launchId } = deployment;
const rpc = process.env.ECHOTILL_KEEPER_RPC_URL || deployment.rpcUrl;
const chain = defineChain({
  id: deployment.chainId, name: "Elysium", nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
  rpcUrls: { default: { http: [rpc] } },
  contracts: { multicall3: { address: "0xcA11bde05977b3631167028862bE2a173976CA11" } },
});
const transport = http(rpc, { timeout: 8000, retryCount: 1 });
const publicClient = createPublicClient({ chain, transport });
const wallet = account && createWalletClient({ account, chain, transport });
const maxCost = parseEther(process.env.ECHOTILL_KEEPER_MAX_TX_HYPE ?? "0.001");
if (maxCost <= 0n) throw new Error("Keeper gas cap must be positive");
const dir = process.env.ECHOTILL_KEEPER_STATE_DIR || ".keeper";
const journal = account && join(dir, `${chain.id}-${rewards.toLowerCase()}-${account.address.toLowerCase()}.json`);
const confirmationDepth = 2n;
const vaultAbi = parseAbi([
  "function hook() view returns (address)",
  "function launchId() view returns (uint256)",
  "function fundedThrough() view returns (uint256)",
  "function processedSequence() view returns (uint256)",
  "function queuedChanges() view returns (uint256)",
  "function processedChanges() view returns (uint256)",
  "function projectWallet() view returns (address)",
  "function incomeWallet() view returns (address)",
  "function treasuryPending() view returns (uint256)",
  "function collectFees() returns (uint256)",
  "function sync(uint256 maxSteps) returns (uint256)",
  "function withdrawTreasury(uint256 amount)",
  "event TreasuryWithdrawn(address indexed recipient, uint256 amount)",
]);
const hookAbi = parseAbi(["function feeCount(uint256 launchId) view returns (uint256)"]);
const vault = (functionName) => ({ address: rewards, abi: vaultAbi, functionName });
const counters = [
  { address: hook, abi: hookAbi, functionName: "feeCount", args: [BigInt(launchId)] },
  ...["fundedThrough", "processedSequence", "queuedChanges", "processedChanges"].map(vault),
  ...(expectedIncome ? [vault("treasuryPending")] : []),
];

let lastStatus = "";
function log(state, fields = {}) {
  const line = JSON.stringify({ state, ...fields }, (_, value) => typeof value === "bigint" ? String(value) : value);
  if (line !== lastStatus) console.log(`${new Date().toISOString()} ${line}`);
  lastStatus = line;
}

function pendingTransaction() {
  try { return JSON.parse(readFileSync(journal, "utf8")); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
}

async function broadcast({ raw, hash, functionName }) {
  try {
    await publicClient.sendRawTransaction({ serializedTransaction: raw });
    log("submitted", { functionName, hash });
  } catch {
    // A dropped response can still mean the RPC accepted the transaction.
    log("awaiting broadcast confirmation", { functionName, hash });
  }
}

async function reconcile(tx) {
  const { hash, raw, nonce, functionName } = tx;
  if (keccak256(raw) !== hash) throw new Error("Keeper transaction journal is invalid");
  const receipt = await publicClient.getTransactionReceipt({ hash }).catch((error) => {
    if (!(error instanceof TransactionReceiptNotFoundError)) throw error;
  });
  if (receipt) {
    const head = await publicClient.getBlockNumber({ cacheTime: 0 });
    if (head < receipt.blockNumber + confirmationDepth) return 5000;
    const block = await publicClient.getBlock({ blockNumber: receipt.blockNumber });
    if (block.hash === receipt.blockHash) {
      const details = { functionName, hash, block: receipt.blockNumber };
      if (receipt.status === "success" && functionName === "withdrawTreasury") {
        const [withdrawal] = parseEventLogs({
          abi: vaultAbi, eventName: "TreasuryWithdrawn",
          logs: receipt.logs.filter((entry) => isAddressEqual(entry.address, rewards)),
        });
        if (!withdrawal || (expectedIncome && !isAddressEqual(withdrawal.args.recipient, expectedIncome))) {
          throw new Error("Treasury withdrawal receipt does not match the income wallet");
        }
        details.recipient = withdrawal.args.recipient;
        details.amountHype = formatEther(withdrawal.args.amount);
      }
      unlinkSync(journal);
      log(receipt.status === "success" ? "confirmed" : "reverted", details);
      return receipt.status === "success" ? 0 : 20_000;
    }
  }

  const latest = await publicClient.getTransactionCount({ address: account.address });
  if (latest > nonce) {
    const head = await publicClient.getBlockNumber({ cacheTime: 0 });
    if (head < confirmationDepth) return 5000;
    const blockNumber = head - confirmationDepth;
    const before = await publicClient.getBlock({ blockNumber });
    const confirmed = await publicClient.getTransactionCount({ address: account.address, blockNumber });
    if (confirmed <= nonce) return 5000;
    const after = await publicClient.getBlock({ blockNumber });
    if (!before.hash || before.hash !== after.hash) return 5000;
    unlinkSync(journal);
    log("confirmed nonce consumed; rechecking settlement counters", { functionName, hash, nonce, block: blockNumber });
    return 0;
  }
  const pending = await publicClient.getTransactionCount({ address: account.address, blockTag: "pending" });
  if (latest === nonce && pending === nonce) await broadcast(tx);
  return 5000;
}

async function poll() {
  const tx = account && pendingTransaction();
  if (tx) return reconcile(tx);

  const [feeCount, funded, processed, queued, changes, treasury = 0n] = await publicClient.multicall({
    contracts: counters, allowFailure: false,
  });
  if (processed > funded || funded > feeCount || changes > queued) throw new Error("Invalid settlement counters");
  const collect = processed === funded && feeCount > funded;
  const action = treasury > 0n ? "withdrawTreasury"
    : collect ? "collectFees" : (processed < funded || queued > changes ? "sync" : null);
  if (!action || check) {
    log(action ? "work pending" : "caught up", { action, feeCount, funded, processed, queued, changes,
      ...(expectedIncome && { treasuryPendingHype: formatEther(treasury), incomeWallet: expectedIncome }),
    });
    return 20_000;
  }

  const address = account.address;
  const [nonce, pending, balance] = await Promise.all([
    publicClient.getTransactionCount({ address }),
    publicClient.getTransactionCount({ address, blockTag: "pending" }),
    publicClient.getBalance({ address }),
  ]);
  if (nonce !== pending) {
    log("waiting for existing transaction", { nonce, pending });
    return 20_000;
  }
  if (balance === 0n) {
    log("waiting for gas", { address, balance: "0" });
    return 20_000;
  }

  for (const limit of action === "sync" ? [32n, 16n, 8n, 4n, 2n, 1n] : [0n]) {
    const args = action === "withdrawTreasury" ? [treasury] : action === "sync" ? [limit] : [];
    const call = { ...vault(action), account, args };
    const { result } = await publicClient.simulateContract(call);
    if (action === "sync" && result === 0n) return 20_000;
    const estimated = await publicClient.estimateContractGas(call);
    const gas = (estimated * 125n + 99n) / 100n;
    const request = await wallet.prepareTransactionRequest({
      chain, account, to: rewards, data: encodeFunctionData(call), value: 0n, nonce, gas,
    });
    const fee = request.maxFeePerGas ?? request.gasPrice;
    if (fee === undefined) throw new Error("RPC returned no gas price");
    const cost = gas * fee;
    if (cost > maxCost || cost > balance) {
      if (limit > 1n) continue;
      log(cost > maxCost ? "gas cap exceeded" : "waiting for gas", {
        address, balance: formatEther(balance), estimatedMaxHype: formatEther(cost),
      });
      return 20_000;
    }
    const raw = await wallet.signTransaction(request);
    const signed = { raw, hash: keccak256(raw), nonce, functionName: action };
    writeFileSync(journal, JSON.stringify(signed), { flag: "wx", mode: 0o600, flush: true });
    await broadcast(signed);
    return 5000;
  }
}

if (await publicClient.getChainId() !== chain.id) throw new Error("Keeper RPC is on the wrong chain");
const [boundHook, boundLaunch] = await publicClient.multicall({ contracts: [vault("hook"), vault("launchId")], allowFailure: false });
if (boundHook.toLowerCase() !== hook.toLowerCase() || boundLaunch !== BigInt(launchId)) {
  throw new Error("Rewards vault is not bound to the configured launch");
}
if (expectedIncome) {
  const [income, project] = await publicClient.multicall({
    contracts: [vault("incomeWallet"), vault("projectWallet")], allowFailure: false,
  });
  if (!isAddressEqual(income, expectedIncome)) throw new Error("Vault income wallet does not match the keeper configuration");
  if (account && !isAddressEqual(project, account.address)) throw new Error("Automatic withdrawal requires the project administrator");
}
if (account) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const balance = await publicClient.getBalance({ address: account.address });
  log("started", { chain: chain.id, vault: rewards, address: account.address, gasBalanceHype: formatEther(balance),
    ...(expectedIncome && { incomeWallet: expectedIncome }),
  });
}

do {
  try {
    const delay = await poll();
    if (!check && delay > 0) await wait(delay);
  } catch (error) {
    // Short RPC messages omit signed transaction payloads and RPC credentials.
    log("retrying", { error: error.shortMessage ?? error.message });
    if (check) process.exitCode = 1;
    else await wait(20_000);
  }
} while (!check);
