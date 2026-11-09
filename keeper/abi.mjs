import { parseAbi } from 'viem';

export const customFactoryAbi = parseAbi([
  'function launchCount() view returns (uint256)',
  'function hook() view returns (address)',
  'function buyback() view returns (address)',
  'function access() view returns (address)',
  'struct Launch { address token; address creator; address vault; address treasury; bytes32 poolId; uint256 supply; uint64 createdAt; uint16 buyBps; uint16 sellBps; uint16 projectBps; int24 upperTick; }',
  'function getLaunch(uint256 id) view returns (Launch)',
]);
export const customHookAbi = parseAbi([
  'function solvent() view returns (bool)',
  'function projectDue(uint256 launchId) view returns (uint256)',
  'function collectProjectFees(uint256 launchId) returns (uint256)',
  'event ProjectPaid(uint256 indexed launchId,address indexed treasury,uint256 amount)',
]);

export const factoryAbi = parseAbi([
  'event LaunchCreated(uint256 indexed launchId,address indexed token,address indexed dev,address vault,bytes32 poolId,uint256 targetXId,uint8 mode,uint16 buyBps,uint16 sellBps,uint64 createdAt)',
  'event LaunchCreated(uint256 indexed launchId,address indexed token,address indexed dev,address vault,bytes32 poolId,uint256 targetXId,uint8 mode,uint16 buyBps,uint16 sellBps,uint64 createdAt,string metadataURI)',
  'function launchCount() view returns(uint256)',
  'function platformLaunchId() view returns(uint256)',
]);
export const revenueAbi = parseAbi([
  'function launchState(uint256 id) view returns(address dev,uint256 targetXId,address recipientWallet,uint64 createdAt,uint64 endorsedAt,uint256 pendingReward,bool expiredSettled)',
  'function settleExpired(uint256 launchId)',
  'event ExpiredSettled(uint256 indexed launchId,uint256 amount)',
  'function manager() view returns(address)',
  'function accountedLiabilities() view returns(uint256)',
  'function pendingPlatform() view returns(uint256)',
  'function solvent() view returns(bool)',
  'function buybackBudget() view returns(uint256)',
  'function BUYBACK_SOURCE_COUNT() view returns(uint256)',
  'function buybackSources(uint256 index) view returns(uint256)',
  'function totalBuybackReleased() view returns(uint256)',
  'function userLiability() view returns(uint256)',
  'function pendingRewardLiability() view returns(uint256)',
  'function totalPlatformPaid() view returns(uint256)',
  'function unrealizedFees() view returns(uint256)',
  'function platformPayeeCount() view returns(uint256)',
  'function platformPayeeAt(uint256 index) view returns(address)',
  'function platformDue(address wallet) view returns(uint256)',
  'function platformAccrued(address wallet) view returns(uint256)',
  'function platformPaid(address wallet) view returns(uint256)',
  'function totalPlatformAccrued() view returns(uint256)',
  'function availableBuybackBudget() view returns(uint256)',
  'function buybackReceivable() view returns(uint256)',
  'function flushPlatform(address wallet) returns(uint256 amount)',
  'function realize()',
  'event FeeCredited(uint256 indexed launchId,uint256 fee,uint256 creator,uint256 reward,uint256 platform,uint256 buyback,bool rewardPending)',
  'event ExternalFeeCredited(address indexed collector,uint256 fee,uint256 platform,uint256 buyback)',
  'event PlatformPaid(address indexed wallet,uint256 amount)',
  'event PlatformAccrued(address indexed wallet,uint256 amount,uint256 cumulativeAccrued)',
  'event PlatformFlushCompleted(address indexed wallet,uint256 amount,uint256 cumulativePaid)',
  'event FeesRealized(uint256 amount)',
  'event FeesRealizationCompleted(uint256 amount)',
]);
export const buybackAbi = parseAbi([
  'function getAutoConfig() view returns((bool enabled,uint128 minAmount,uint128 maxAmount,uint16 maxImpactBps,uint16 slippageBps,uint32 minInterval,uint32 maxInterval) config,uint64 revision)',
  'function budget() view returns(uint256)',
  'function lastAutoAt() view returns(uint64)',
  'function platformConfiguredAt() view returns(uint64)',
  'function platformInfo() view returns(address token,uint256 launchId,uint64 createdAt,bytes32 poolId)',
  'function quote(uint256 amount) returns(uint256 quotedOut,uint256 spotOut,uint256 impactBps)',
  'function executeAuto(bytes32 task,uint256 amount,uint256 quotedOut,uint64 configRevision,uint256 deadline)',
  'event BuybackBurned(bytes32 indexed task,bool automatic,uint256 hypeSpent,uint256 tokensBurned,uint64 configRevision)',
  'function completedTasks(bytes32 task) view returns(bool)',
]);
export const accessAbi = parseAbi(['function keeper() view returns(address)','function hook() view returns(address)']);
export const tokenAbi = parseAbi(['event Transfer(address indexed from,address indexed to,uint256 value)']);
