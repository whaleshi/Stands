import { keccak256, parseAbi, parseAbiParameters, stringToHex, zeroAddress, type Address, type Hex } from "viem";
import { INFRA } from "./market";
import settlement from "./settlement-deployment.json";

// Elysium LaunchCreated(3), block 3402616.
export const deployment = {
  launchId: BigInt(settlement.launchId),
  launchBlock: 3402616n,
  token: "0x8a8521B19AF7e46c63b3888B188F091A7F0a9538",
  factory: "0xD4308A1d854DA760C58FcA04f90c959D330BDa41",
  factoryHash: "0x39713b7da3b7ae52ac7db3db26e97c8c8f5082d76d13bad03b90ac7ede926d43",
  hook: settlement.hook as Address,
  hookHash: "0x9d28d1b77832dfb7f7c9a68f1fbf6c5bf749b12b9a942348fc84ed2da3949605",
  poolId: "0x3aa16fa26cd0a30e3ca0d96c6029df85d0e96a60d0be6a4c8c70056e3e487fb6",
  rewards: settlement.rewards as Address,
  machine: "0x413CfDeD26db477cE16D5815F1Ea5D7f79032864",
  market: "0xA96D38Cb6069c6E07d413Eb905bB3348F4740e76",
  router: INFRA["Universal Router"],
  manager: INFRA.PoolManager,
  quoter: INFRA["V4 Quoter"],
  stateView: INFRA.StateView,
  permit2: INFRA.Permit2,
  tokenSymbol: "ECHO",
  tokenName: "Echotill.xyz",
} as const;

const keyTuple = "(address currency0, address currency1, uint24 fee, int24 tickSpacing, address hooks)";
export const poolKey = { currency0: zeroAddress, currency1: deployment.token, fee: 0, tickSpacing: 60, hooks: deployment.hook } as const;
export const referralTag = keccak256(stringToHex("STANDS_V4_REFERRAL_V1")).slice(0, 10) as Hex;

export const factoryAbi = parseAbi([
  "struct Launch { address token; address creator; address vault; address treasury; bytes32 poolId; uint256 supply; uint64 createdAt; uint16 buyBps; uint16 sellBps; uint16 projectBps; int24 upperTick; }",
  "function getLaunch(uint256 id) view returns (Launch)",
  `function poolKey(uint256 id) view returns (${keyTuple} key)`,
  "function tradingOpenedAt(uint256 id) view returns (uint64)",
  "function launchIdOfToken(address token) view returns (uint256)",
  "function hook() view returns (address)",
  "function manager() view returns (address)",
  "function router() view returns (address)",
  "event LaunchCreated(uint256 indexed launchId, address indexed token, address indexed creator, address vault, address treasury, bytes32 poolId, uint256 supply, uint16 buyBps, uint16 sellBps, uint16 projectBps, int24 upperTick, string metadataURI)",
]);

export const hookAbi = parseAbi([
  "function feeCount(uint256 launchId) view returns (uint256)",
  "function projectDue(uint256 launchId) view returns (uint256)",
  "event TradeFees(uint256 indexed launchId, uint256 indexed sequence, bytes32 indexed poolId, address trader, bool buy, uint256 grossHype, uint256 fee, uint256 projectFee, uint256 buybackFee, uint256 referral)",
]);

export const poolAbi = parseAbi([
  "event Swap(bytes32 indexed id, address indexed sender, int128 amount0, int128 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick, uint24 fee)",
]);
export const stateViewAbi = parseAbi(["function getSlot0(bytes32 id) view returns (uint160 sqrtPriceX96, int24 tick, uint24 protocolFee, uint24 lpFee)"]);

export const rewardsAbi = parseAbi([
  "struct Rewards { uint256 commission; uint256 cashback; uint256 publicReward; }",
  "struct Attribution { uint16 machineId; uint64 expiresAt; address beneficiary; bool repeat; }",
  "function launchId() view returns (uint256)",
  "function projectWallet() view returns (address)",
  "function REFERRAL_MINIMUM() view returns (uint256)",
  "function echo() view returns (address)",
  "function factory() view returns (address)",
  "function poolId() view returns (bytes32)",
  "function machineNFT() view returns (address)",
  "function minimumLit() view returns (uint16)",
  "function minimumHolders() view returns (uint16)",
  "function fundedThrough() view returns (uint256)",
  "function processedSequence() view returns (uint256)",
  "function queuedChanges() view returns (uint256)",
  "function processedChanges() view returns (uint256)",
  "function bindOfficialMarket(address factory, uint256 id, address machine)",
  "function publicRewardStatus() view returns (uint256 lit, uint256 holders, uint64 startedAt, uint32 duration, uint256 accumulated, uint256 released)",
  "function pendingOf(address wallet) view returns (Rewards pending)",
  "function claimedOf(address wallet) view returns (Rewards claimed)",
  "function previewAttribution(address buyer, uint256 candidateId, uint256 grossHype) view returns (Attribution attribution, bool caughtUp)",
  "function collectFees() returns (uint256 amount)",
  "function sync(uint256 maxSteps) returns (uint256 steps)",
  "function claimRewards(address recipient) returns (uint256 amount)",
  "event ReferralBound(address indexed buyer, uint256 indexed machineId, uint64 startedAt, uint64 expiresAt)",
  "event SwapSettled(uint256 indexed sequence, address indexed trader, uint256 indexed machineId, uint64 tradedAt, bool buy, bool repeat, address beneficiary, uint256 grossHype, uint256 projectFee, Rewards rewards)",
  "event RewardsClaimed(address indexed account, address indexed recipient, Rewards amounts)",
]);

export const machineAbi = parseAbi([
  "function vault() view returns (address)",
  "function getApproved(uint256 id) view returns (address)",
  "function isApprovedForAll(address owner, address operator) view returns (bool)",
  "function approve(address to, uint256 id)",
  "function light() returns (uint256 id)",
  "event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)",
  "event Approval(address indexed owner, address indexed approved, uint256 indexed tokenId)",
  "event ApprovalForAll(address indexed owner, address indexed operator, bool approved)",
  "event TokenApprovalRevoked(uint256 indexed machineId, address indexed approved)",
  "event OperatorApprovalRevoked(address indexed owner, address indexed operator)",
  "event MachineLit(uint256 indexed machineId, address indexed minter, uint8 edition, uint16 weight)",
]);

export const marketAbi = parseAbi([
  "function machineNFT() view returns (address)",
  "function listings(uint256 id) view returns (address seller, uint64 expiresAt, uint256 price, uint256 nonce, uint256 ownershipVersion)",
  "function proceedsOf(address seller) view returns (uint256)",
  "function claimedProceedsOf(address seller) view returns (uint256)",
  "function list(uint256 id, uint256 price, uint64 expiresAt) returns (uint256 nonce)",
  "function cancel(uint256 id)",
  "function buy(uint256 id, uint256 expectedNonce, uint256 expectedPrice) payable",
  "function withdrawProceeds(address recipient) returns (uint256 amount)",
  "event Listed(uint256 indexed machineId, address indexed seller, uint256 indexed nonce, uint256 price, uint64 expiresAt)",
  "event Canceled(uint256 indexed machineId, address indexed seller, uint256 indexed nonce)",
  "event Purchased(uint256 indexed machineId, address indexed seller, address indexed buyer, uint256 nonce, uint256 price)",
  "event ProceedsWithdrawn(address indexed seller, address indexed recipient, uint256 amount)",
]);

export const tokenAbi = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function balanceOf(address wallet) view returns (uint256)",
  "function totalSupply() view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
]);
export const routerAbi = parseAbi(["function execute(bytes commands, bytes[] inputs, uint256 deadline) payable"]);
export const quoterAbi = parseAbi([
  `function quoteExactInputSingle((${keyTuple} poolKey, bool zeroForOne, uint128 exactAmount, bytes hookData) params) returns (uint256 amountOut, uint256 gasEstimate)`,
  `function quoteExactOutputSingle((${keyTuple} poolKey, bool zeroForOne, uint128 exactAmount, bytes hookData) params) returns (uint256 amountIn, uint256 gasEstimate)`,
]);
export const permit2Abi = parseAbi([
  "function allowance(address owner, address token, address spender) view returns (uint160 amount, uint48 expiration, uint48 nonce)",
  "function approve(address token, address spender, uint160 amount, uint48 expiration)",
]);

export const swapParameters = parseAbiParameters(`(${keyTuple} poolKey, bool zeroForOne, uint128 amountIn, uint128 amountOutMinimum, uint256 minHopPriceX36, bytes hookData)`);
export const currencyAmount = parseAbiParameters("address currency, uint256 amount");
export const actionsAndParameters = parseAbiParameters("bytes actions, bytes[] params");
export type ChainTransaction = { to: Address; data: Hex; value?: bigint };
