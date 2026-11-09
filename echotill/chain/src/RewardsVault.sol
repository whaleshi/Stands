// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Address} from "@openzeppelin/contracts/utils/Address.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IEcho, IMachineNFT, IMachineVault} from "./interfaces/IMachines.sol";
import {IStandsFactory, IStandsHook} from "./interfaces/IStands.sol";

contract RewardsVault is IMachineVault, ReentrancyGuard {
    uint256 public constant REFERRAL_MINIMUM = 0.1 ether;
    uint64 public constant REFERRAL_TERM = 30 days;
    uint256 private constant INDEX_SCALE = 1e27;
    uint256 private constant BPS = 10_000;

    struct Rewards {
        uint256 commission;
        uint256 cashback;
        uint256 publicReward;
    }

    struct Account {
        uint256 weight;
        uint256 index;
        uint256 fraction;
        Rewards pending;
        Rewards claimed;
    }

    struct Binding {
        uint16 machineId;
        uint64 startedAt;
        uint64 expiresAt;
    }

    struct Attribution {
        uint16 machineId;
        uint64 expiresAt;
        address beneficiary;
        bool repeat;
    }

    struct OwnershipChange {
        uint256 afterSequence;
        address from;
        uint64 at;
        address to;
        uint16 machineId;
        uint16 weight;
    }

    address public immutable projectWallet;
    address payable public immutable incomeWallet;
    uint16 public immutable minimumLit;
    /// @notice Zero means the start of public rewards has no holder count requirement.
    uint16 public immutable minimumHolders;
    uint32 public immutable releaseDuration;

    IStandsFactory public factory;
    IStandsHook public hook;
    address public poolManager;
    IEcho public override echo;
    IMachineNFT public machineNFT;
    uint256 public launchId;
    bytes32 public poolId;
    uint256 public fundedThrough;
    uint256 public processedSequence;
    uint256 public queuedChanges;
    uint256 public processedChanges;
    uint64 public accountedThrough;
    uint256 public reservedHype;
    uint256 public treasuryPending;
    uint256 public litCount;
    uint256 public holderCount;
    uint256 public totalWeight;
    uint256 public rewardIndex;
    uint64 public releaseStartedAt;
    uint256 public startupPool;
    uint256 public startupReleased;

    mapping(address => Binding) public bindingOf;
    mapping(uint256 => address) public settledOwnerOf;
    mapping(address => Account) private accounts;
    mapping(uint256 => OwnershipChange) private ownershipChanges;

    error Unauthorized();
    error InvalidConfiguration();
    error InvalidLaunch();
    error AlreadyBound();
    error MarketNotBound();
    error InvalidFeeRecord();
    error InvalidOwnershipChange();
    error InvalidTimeline();
    error InsufficientFunding();
    error InvalidRecipient();
    error InvalidAmount();

    event MarketBound(uint256 indexed launchId, bytes32 indexed poolId, address indexed echo, address machineNFT);
    event FeesCollected(uint256 indexed fundedThrough, uint256 amount);
    event OwnershipQueued(uint256 indexed machineId, uint256 indexed afterSequence, address from, address to);
    event ReferralBound(address indexed buyer, uint256 indexed machineId, uint64 startedAt, uint64 expiresAt);
    event SwapSettled(
        uint256 indexed sequence,
        address indexed trader,
        uint256 indexed machineId,
        uint64 tradedAt,
        bool buy,
        bool repeat,
        address beneficiary,
        uint256 grossHype,
        uint256 projectFee,
        Rewards rewards
    );
    event PublicRewardsStarted(uint64 startedAt, uint256 startupPool, uint256 totalWeight);
    event StartupRewardsReleased(uint64 at, uint256 amount);
    event RewardsClaimed(address indexed account, address indexed recipient, Rewards amounts);
    event TreasuryWithdrawn(address indexed recipient, uint256 amount);

    constructor(
        address admin_,
        address payable incomeWallet_,
        uint16 minimumLit_,
        uint16 minimumHolders_,
        uint32 releaseDuration_
    ) {
        if (
            admin_ == address(0) || incomeWallet_ == address(0) || incomeWallet_ == address(this) || minimumLit_ == 0
                || minimumLit_ > 4096 || minimumLit_ < minimumHolders_ || releaseDuration_ == 0
        ) {
            revert InvalidConfiguration();
        }

        projectWallet = admin_;
        incomeWallet = incomeWallet_;
        minimumLit = minimumLit_;
        minimumHolders = minimumHolders_;
        releaseDuration = releaseDuration_;
    }

    modifier onlyProject() {
        if (msg.sender != projectWallet) revert Unauthorized();
        _;
    }

    modifier onlyBound() {
        if (launchId == 0) revert MarketNotBound();
        _;
    }

    receive() external payable {
        // Stands may pay before binding. Only verified fee records can create ledger credits.
        if (poolManager != address(0) && msg.sender != poolManager) revert Unauthorized();
    }

    function bindOfficialMarket(IStandsFactory factory_, uint256 id, IMachineNFT machine) external onlyProject {
        if (launchId != 0) revert AlreadyBound();
        if (id == 0 || address(machine).code.length == 0 || address(machine.vault()) != address(this)) {
            revert InvalidLaunch();
        }

        if (address(factory_).code.length == 0) revert InvalidConfiguration();
        IStandsHook hook_ = factory_.hook();
        address manager = factory_.manager();
        if (
            address(hook_).code.length == 0 || manager.code.length == 0 || factory_.router().code.length == 0
                || hook_.factory() != address(factory_) || hook_.poolManager() != manager
                || factory_.tradingOpenedAt(0) != 0
        ) revert InvalidConfiguration();

        IStandsFactory.Launch memory launch = factory_.getLaunch(id);
        if (
            launch.creator == address(0) || launch.treasury != address(this) || launch.token.code.length == 0
                || launch.supply != 4096 ether || launch.buyBps != 400 || launch.sellBps != 400
                || launch.projectBps != 8_000 || launch.poolId == bytes32(0)
        ) revert InvalidLaunch();

        IStandsFactory.PoolKey memory key = factory_.poolKey(id);
        if (
            key.currency0 != address(0) || key.currency1 != launch.token || key.hooks != address(hook_) || key.fee != 0
                || key.tickSpacing != 60 || keccak256(abi.encode(key)) != launch.poolId
                || IEcho(launch.token).decimals() != 18
        ) revert InvalidLaunch();

        factory = factory_;
        hook = hook_;
        poolManager = manager;
        launchId = id;
        poolId = launch.poolId;
        echo = IEcho(launch.token);
        machineNFT = machine;
        emit MarketBound(id, poolId, address(echo), address(machine));
    }

    function collectFees() external nonReentrant onlyBound returns (uint256 amount) {
        uint256 due = hook.projectDue(launchId);
        if (due != 0) {
            uint256 balanceBefore = address(this).balance;
            amount = hook.collectProjectFees(launchId);
            if (amount != due || address(this).balance != balanceBefore + amount || hook.projectDue(launchId) != 0) {
                revert InsufficientFunding();
            }
        }
        // A third party can collect from Stands first. A zero due confirms those records were paid.
        fundedThrough = hook.feeCount(launchId);
        emit FeesCollected(fundedThrough, amount);
    }

    function onMachineTransfer(uint256 id, address from, address to, uint16 weight) external override {
        if (msg.sender != address(machineNFT)) revert Unauthorized();
        if (id == 0 || id > 4096 || from == to || to == address(0) || weight == 0) revert InvalidOwnershipChange();

        // The transfer follows all swaps already recorded by Stands, including swaps in this block.
        uint256 afterSequence = hook.feeCount(launchId);
        ownershipChanges[++queuedChanges] = OwnershipChange({
            afterSequence: afterSequence,
            from: from,
            at: uint64(block.timestamp),
            to: to,
            machineId: SafeCast.toUint16(id),
            weight: weight
        });
        emit OwnershipQueued(id, afterSequence, from, to);
    }

    function sync(uint256 maxSteps) external nonReentrant onlyBound returns (uint256 steps) {
        while (steps < maxSteps) {
            uint256 nextChange = processedChanges + 1;
            OwnershipChange memory change = ownershipChanges[nextChange];
            if (nextChange <= queuedChanges && change.afterSequence == processedSequence) {
                _applyOwnershipChange(change);
                delete ownershipChanges[nextChange];
                processedChanges = nextChange;
            } else if (processedSequence < fundedThrough) {
                uint256 nextSequence = processedSequence + 1;
                _applyTrade(nextSequence);
                processedSequence = nextSequence;
            } else {
                break;
            }
            ++steps;
        }
        _advanceWhenCaughtUp();
    }

    function previewAttribution(address buyer, uint256 candidateId, uint256 grossHype)
        external
        view
        returns (Attribution memory attribution, bool caughtUp)
    {
        attribution = _attribution(buyer, candidateId, grossHype, uint64(block.timestamp));
        caughtUp = _caughtUp();
    }

    function publicRewardStatus()
        external
        view
        returns (uint256 lit, uint256 holders, uint64 startedAt, uint32 duration, uint256 accumulated, uint256 released)
    {
        return (litCount, holderCount, releaseStartedAt, releaseDuration, startupPool, _availableRelease());
    }

    function pendingOf(address wallet) external view returns (Rewards memory pending) {
        Account storage account = accounts[wallet];
        pending = account.pending;
        uint256 index = rewardIndex;
        uint256 additionalRelease = _availableRelease() - startupReleased;
        if (additionalRelease != 0) index += Math.mulDiv(additionalRelease, INDEX_SCALE, totalWeight);
        (uint256 additionalReward,) = _accrued(account, index);
        pending.publicReward += additionalReward;
    }

    function claimedOf(address wallet) external view returns (Rewards memory) {
        return accounts[wallet].claimed;
    }

    function claimRewards(address payable recipient) external nonReentrant onlyBound returns (uint256 amount) {
        if (recipient == address(0)) revert InvalidRecipient();
        _advanceWhenCaughtUp();
        Account storage account = accounts[msg.sender];
        _checkpoint(account);

        Rewards memory pending = account.pending;
        amount = pending.commission + pending.cashback + pending.publicReward;
        if (amount == 0) revert InvalidAmount();

        delete account.pending;
        account.claimed.commission += pending.commission;
        account.claimed.cashback += pending.cashback;
        account.claimed.publicReward += pending.publicReward;
        reservedHype -= amount;
        Address.sendValue(recipient, amount);
        emit RewardsClaimed(msg.sender, recipient, pending);
    }

    function withdrawTreasury(uint256 amount) external onlyProject nonReentrant {
        if (amount == 0 || amount > treasuryPending) revert InvalidAmount();
        treasuryPending -= amount;
        reservedHype -= amount;
        Address.sendValue(incomeWallet, amount);
        emit TreasuryWithdrawn(incomeWallet, amount);
    }

    function _applyTrade(uint256 sequence) private {
        IStandsHook.FeeRecord memory trade = hook.feeRecords(launchId, sequence);
        if (trade.projectFee == 0 || trade.projectFee > trade.grossHype) revert InvalidFeeRecord();
        uint256 reserve = reservedHype + trade.projectFee;
        if (reserve > address(this).balance) revert InsufficientFunding();
        reservedHype = reserve;
        _advanceTo(trade.at);

        Attribution memory attribution;
        Rewards memory rewards;
        if (trade.buy) attribution = _attribution(trade.trader, trade.referral, trade.grossHype, trade.at);
        if (attribution.machineId != 0) {
            if (!attribution.repeat) {
                bindingOf[trade.trader] =
                    Binding({machineId: attribution.machineId, startedAt: trade.at, expiresAt: attribution.expiresAt});
                emit ReferralBound(trade.trader, attribution.machineId, trade.at, attribution.expiresAt);
            }
            rewards.commission = uint256(trade.projectFee) * 2_500 / BPS;
            rewards.cashback = uint256(trade.projectFee) * 625 / BPS;
            accounts[attribution.beneficiary].pending.commission += rewards.commission;
            accounts[trade.trader].pending.cashback += rewards.cashback;
        }

        uint256 treasury = uint256(trade.projectFee) * 3_125 / BPS;
        treasuryPending += treasury;
        rewards.publicReward = trade.projectFee - treasury - rewards.commission - rewards.cashback;
        if (releaseStartedAt == 0) {
            startupPool += rewards.publicReward;
        } else {
            _distributePublic(rewards.publicReward);
        }
        emit SwapSettled(
            sequence,
            trade.trader,
            attribution.machineId,
            trade.at,
            trade.buy,
            attribution.repeat,
            attribution.beneficiary,
            trade.grossHype,
            trade.projectFee,
            rewards
        );
    }

    function _attribution(address buyer, uint256 candidateId, uint256 grossHype, uint64 at)
        private
        view
        returns (Attribution memory result)
    {
        if (buyer == address(0)) return result;
        Binding memory previous = bindingOf[buyer];
        if (previous.expiresAt > at) {
            address owner = settledOwnerOf[previous.machineId];
            if (owner != address(0) && owner != buyer) {
                return Attribution({
                    machineId: previous.machineId, expiresAt: previous.expiresAt, beneficiary: owner, repeat: true
                });
            }
            return result;
        }
        address candidateOwner = settledOwnerOf[candidateId];
        if (grossHype >= REFERRAL_MINIMUM && candidateOwner != address(0) && candidateOwner != buyer) {
            return Attribution({
                machineId: SafeCast.toUint16(candidateId),
                expiresAt: at + REFERRAL_TERM,
                beneficiary: candidateOwner,
                repeat: false
            });
        }
    }

    function _applyOwnershipChange(OwnershipChange memory change) private {
        if (settledOwnerOf[change.machineId] != change.from) revert InvalidOwnershipChange();
        _advanceTo(change.at);

        if (change.from == address(0)) {
            ++litCount;
            totalWeight += change.weight;
        } else {
            Account storage from = accounts[change.from];
            _checkpoint(from);
            from.weight -= change.weight;
            if (from.weight == 0) --holderCount;
        }
        Account storage to = accounts[change.to];
        _checkpoint(to);
        if (to.weight == 0) ++holderCount;
        to.weight += change.weight;
        settledOwnerOf[change.machineId] = change.to;

        if (releaseStartedAt == 0 && litCount >= minimumLit && holderCount >= minimumHolders) {
            releaseStartedAt = change.at;
            emit PublicRewardsStarted(change.at, startupPool, totalWeight);
        }
    }

    function _caughtUp() private view returns (bool) {
        return launchId != 0 && processedChanges == queuedChanges && processedSequence == hook.feeCount(launchId);
    }

    function _advanceWhenCaughtUp() private {
        if (_caughtUp()) _advanceTo(uint64(block.timestamp));
    }

    function _advanceTo(uint64 at) private {
        if (at == 0 || at < accountedThrough || at > block.timestamp) revert InvalidTimeline();
        accountedThrough = at;
        uint256 cumulative = _releasedAt(at);
        uint256 amount = cumulative - startupReleased;
        if (amount == 0) return;
        startupReleased = cumulative;
        _distributePublic(amount);
        emit StartupRewardsReleased(at, amount);
    }

    function _availableRelease() private view returns (uint256) {
        if (releaseStartedAt != 0 && startupReleased < startupPool && _caughtUp()) {
            return _releasedAt(uint64(block.timestamp));
        }
        return startupReleased;
    }

    function _releasedAt(uint64 at) private view returns (uint256) {
        if (releaseStartedAt == 0 || at <= releaseStartedAt) return 0;
        uint256 elapsed = Math.min(at - releaseStartedAt, releaseDuration);
        return Math.mulDiv(startupPool, elapsed, releaseDuration);
    }

    function _distributePublic(uint256 amount) private {
        // Index rounding dust stays reserved in the vault.
        rewardIndex += Math.mulDiv(amount, INDEX_SCALE, totalWeight);
    }

    function _checkpoint(Account storage account) private {
        if (account.index == rewardIndex) return;
        (uint256 amount, uint256 fraction) = _accrued(account, rewardIndex);
        account.pending.publicReward += amount;
        account.fraction = fraction;
        account.index = rewardIndex;
    }

    function _accrued(Account storage account, uint256 index) private view returns (uint256 amount, uint256 fraction) {
        uint256 difference = index - account.index;
        amount = Math.mulDiv(account.weight, difference, INDEX_SCALE);
        fraction = account.fraction + mulmod(account.weight, difference, INDEX_SCALE);
        amount += fraction / INDEX_SCALE;
        fraction %= INDEX_SCALE;
    }
}
