# Echotill 合约

使用 Solidity 0.8.26 和 Foundry。Stands 负责正式 ECHO、官方池和交易手续费。Echotill 合约从已绑定的 Stands Hook 读取真实成交并结算奖励。

```sh
cd chain
npm ci
forge build
forge test -vv
```

## 主网流程

1. 设置 `ECHOTILL_ADMIN_WALLET` 和 `ECHOTILL_INCOME_WALLET` 的 Elysium 公开地址，再用项目管理员钱包执行 `PredeployEchotill` 部署金库、机器和市场。两个地址在部署时锁定。正式版首笔归属门槛是扣费前 0.1 HYPE。累计点亮 16 台机器即启动公共奖励，持有钱包数量不限，启动前积累的公共奖励在 60 分钟内线性释放。
2. 用 Stands 白名单钱包创建待开盘池。填写 4,096 枚代币、买卖各 4%、项目分成 80%，把本次部署的 `RewardsVault` 填为收款地址。
3. 从 Stands 发行交易的已确认回执，读取发出 `LaunchCreated` 的合约地址及事件中的发行编号，分别填入 `STANDS_OPENING_FACTORY` 和 `STANDS_LAUNCH_ID`。同时配置 `ECHOTILL_REWARDS_VAULT`、`ECHOTILL_MACHINE_NFT` 和 `ECHOTILL_MARKET`。脚本从 Factory 读取 Hook；如已取得 Stands 官方部署清单，可用 `STANDS_OPENING_FACTORY_CODE_HASH` 和 `STANDS_OPENING_HOOK_CODE_HASH` 增加字节码核对。
4. 用项目管理员钱包执行 `BindEchotill`。金库核对正式发行、官方池、收款地址和费率，成功后锁定结算来源。绑定确认后，由发行钱包在 Stands 开盘。

下面两条命令是部署和绑定模拟。将 `echotill` 换成你本机项目管理员的 Foundry keystore 名称。正式签名时启用 `--broadcast`。

```sh
forge script script/EchotillDeployment.s.sol:PredeployEchotill --rpc-url "$ELYSIUM_RPC_URL" --account echotill
forge script script/EchotillDeployment.s.sol:BindEchotill --rpc-url "$ELYSIUM_RPC_URL" --account echotill
```

## 账本接入

- 金库部署后即可接收原生 HYPE。绑定前的官方划款在绑定后按 Stands 流水补结；普通转账不产生奖励或项目收入。
- 任意地址可调用 `RewardsVault.collectFees()` 拉取本发行应付的 HYPE，或确认由第三方提前从 Stands 划付的手续费。随后分批调用 `sync(maxSteps)` 处理到账的成交和 NFT 所有权记录。索引用 `fundedThrough`、`processedSequence`、`queuedChanges`、`processedChanges` 判断进度。
- 项目管理员调用 `withdrawTreasury(amount)` 提取项目收入。金库只向部署时登记的 `incomeWallet()` 付款。正式版 Keeper 使用管理员的 Elysium 钱包支付 Gas、调用 `collectFees()` 和 `sync(maxSteps)`。
- 官网按 `tradingOpenedAt(launchId)` 启用交易。归属买入由 Stands 官方 Router 传入 `abi.encodePacked(REFERRAL_TAG, uint256(machineId))`。以金库结算事件记录真实归属。
- `pendingOf` 和 `claimedOf` 返回佣金、买家返现和公共奖励。玩家通过 `claimRewards(recipient)` 一次领取已可领的三项。市场售款另读 `proceedsOf` 和 `claimedProceedsOf`，通过 `withdrawProceeds(recipient)` 提取。
- 点亮前将 1 ECHO 授权给 `MachineNFT`。NFT 元数据由合约生成，五张图片使用已固定在 Stands IPFS 的 URI。

完整费率和验收规则见 [Echotill MVP 发行与合约规格](../Echotill_MVP_Final.md)。
