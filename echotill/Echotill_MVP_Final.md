# Echotill MVP 发行与合约规格

**产品** Echotill · **域名** echotill.xyz · **网络** Elysium 主网 · **版本** 2026-11-09

玩家用 HYPE 买入 ECHO，销毁 1 ECHO 点亮一台机器。达到启动门槛后，亮机按机型权重分享公共 HYPE。通过机器链接带来的合格首单，以及同一钱包在归属期内的复购，为机主赚取 HYPE 佣金。

## 1 发行边界

由项目方用白名单钱包通过 Stands.social 的 V4 Hook 待开盘发行流程创建 Echotill。Stands 发行 ERC-20、配置带开盘开关的 Hook、初始化唯一官方 HYPE/ECHO 池并放入初始单边 ECHO 流动性。Echotill 官网使用同一 ECHO、同一 PoolKey 和 Stands 官方 Router。Echotill 部署奖励金库、机器 NFT 和固定价市场。 [Stands.social](https://stands.social/)

| 项目 | 首发规格 |
| --- | --- |
| 网络 | Elysium，链 ID 99901，原生 HYPE，RPC `https://rpc.elysium.kinetiq.xyz` |
| 发行 | Echotill · ECHO，4,096 枚，18 位小数 |
| 初始估值 | 目标 60 HYPE，对应 0.0146484375 HYPE/ECHO |
| 初始 LP | Stands 在创建时注入单边 ECHO。开盘交易的附带首买为 0 HYPE |
| 池级开盘 | 创建时为待开盘，Hook 拒绝官方池买卖。Echotill 绑定并完成验收后，由原发行钱包开盘 |
| 买卖费 | 买入 400 bps，卖出 400 bps，由创建者在 Stands 确认 |
| Stands 项目金库设置 | 地址填 Echotill 的 `RewardsVault`，项目分成填 80%（8,000 bps），其余 20% 进入 Stands 回购销毁预算 |
| 官方池标识 | 发行后登记 `launchId`、ECHO 地址、`PoolManager`、`PoolKey`、`PoolId`、Hook 和官方 Router |
| LP 退出条件 | 由 Stands 发行规则决定。原方案的 365 天锁定和 48 小时迁移延时为待确认值 |

主网 Factory 的 `openingPrice(4096)` 返回上界 tick 42240，按该值换算初始单价约 0.01464306 HYPE/ECHO，初始 FDV 约 59.978 HYPE。发行后以实际池状态核验价格、LP 范围、LP 费与协议费。60 HYPE 是初始估值目标，初始 LP 注入的是 ECHO。 [Stands 主网部署清单](../Stands-latest-local/contracts/elysium-custom-launch.json) · [发行与初始 LP 源码](../Stands-platform-fees/chain/src/custom/CustomLaunchFactory.sol)

当前核验的通用 Hook 拒绝移除初始 LP。主网上同一模板发行的 4,096 枚样本有 5 个 ECHO 最小单位永久留在 LP 合约。项目方接受因该尾数使理论可点亮上限为 4,095 台。4,096 仍是 ECHO 发行量和 NFT 编号上限，正式可点亮上限以发行后的可销毁供应核算。 [LP 合约](../Stands-platform-fees/chain/src/custom/CustomLaunchFactory.sol#L39) · [Hook 撤出规则](../Stands-platform-fees/chain/src/custom/CustomLaunchHook.sol#L146)

## 2 分账与领取

买入按扣费前实际支付的 HYPE 计费，卖出按扣费前实际毛所得 HYPE 计费。下表以 HYPE 毛额为分母，适用于买卖各 4%、项目分成 80% 的首发配置。

| 收益方 | 有效归属买入 | 普通买入 | 卖出 |
| --- | ---: | ---: | ---: |
| Stands 回购销毁 STANDS | 0.80% | 0.80% | 0.80% |
| 成交时的机主 | 0.80% | 0 | 0 |
| 买家返现 | 0.20% | 0 | 0 |
| 全部亮机的公共奖励 | 1.20% | 2.20% | 2.20% |
| Echotill 项目收入 | 1.00% | 1.00% | 1.00% |
| 总手续费 | **4.00%** | **4.00%** | **4.00%** |
| 其中 Echotill 实收份额 | **3.20%** | **3.20%** | **3.20%** |

推荐保留原定的 0.8% 机主佣金、0.2% 买家返现和 1% 项目收入，把 Echotill 新增的 0.2 个百分点划入公共奖励。买入毛额 1 HYPE 且归属有效时，Stands 留 0.008 HYPE，Echotill 收 0.032 HYPE，再分为机主 0.008、买家 0.002、公共奖励 0.012、项目收入 0.010 HYPE。普通买入或毛所得 1 HYPE 的卖出，Echotill 的 0.032 HYPE 分为公共奖励 0.022 和项目收入 0.010 HYPE。Gas 单独支付。

Echotill 合约以 Hook 流水中实际属于项目的原生 HYPE 金额为分母。项目收入取 3,125 bps，归属买入再取 2,500 bps 给机主和 625 bps 给买家，各项按最小单位向下取整，余数计入公共奖励。启动前的公共份额全额计入待释放池。项目管理员发起项目收入提现，金库将款项转至部署时登记的收入钱包。

成交确定费用和邀请奖励受益人。Stands 的份额当笔计入回购预算，由 Stands 独立执行回购和销毁。项目份额累计后划给奖励金库。已同步的机主佣金、买家返现和已分配的公共奖励可由钱包一次领取，无需提交机器编号。机器市场的卖款走独立领取入口。「我的机器」汇总待同步、待领取和已领取金额，并单列市场售款。

## 3 合约清单与接口

接口名称为 Echotill 拟定规格，Stands 已核验接口见第 4 节。

| 合约或模块 | 功能 | 主要接口 |
| --- | --- | --- |
| `RewardsVault` | 接收 Stands 项目份额、校验并处理逐笔成交、按钱包记佣金和返现、在启动后按亮机权重分公共 HYPE、领取和金库提现 | `bindOfficialMarket(factory, launchId, machineNFT)`、`collectFees()`、`sync(maxSteps)`、`onMachineTransfer(id, from, to, weight)`、`publicRewardStatus()`、`pendingOf(account)`、`claimRewards(recipient)`、`withdrawTreasury(amount)` |
| `Referral` | 内置于 `RewardsVault` 的归属账本。处理候选机器、首单门槛、30 天和复购，读取已处理状态 | `bindingOf(buyer)`、`previewAttribution(buyer, candidateId, grossHype)`，结算入口仅由金库调用 |
| `MachineNFT` | ERC-721，使用 Stands ECHO，原子销毁 1 ECHO 并铸造 1 台亮机，保存编号、机型、权重及所有权版本 | `light()`、`ownerOf(id)`、`tokenURI(id)`、`editionOf(id)`、`weightOf(id)`、`ownershipVersion(id)`，铸造和转让通知 `RewardsVault` |
| `FixedPriceMarket` | 非托管原生 HYPE 固定价市场。挂单、取消、原子交割 NFT 和记卖家应收 | `list(id, price, expiresAt)`、`cancel(id)`、`buy(id, expectedNonce, expectedPrice)`、`proceedsOf(seller)`、`withdrawProceeds(recipient)` |

部署时固定登记项目管理员和收入钱包。管理员绑定官方池并发起项目收入提现。正式版 Keeper 使用管理员钱包收取手续费、分批结算并支付 Gas。Stands 白名单发行钱包负责创建和开盘。`MachineNFT` 固定引用金库，市场固定引用 NFT。发行后管理员执行一次 `bindOfficialMarket(factory, launchId, machineNFT)`，读取并锁定正式代币和官方池，校验发行存在、项目收款人、发行量、费率和 NFT 的金库引用。金库在绑定前即可收款，只有已核验且到账的 Stands 成交流水才能记账。绑定后，金库只接受绑定的 PoolManager 直接划款，并开放点亮、挂单和分账。提现先扣账再发送，领取和市场操作加重入保护。Stands 池的交易权限由 Stands 合约决定。

## 4 Stands 结算接口与时序

### 4.1 手续费结算接口

已核验的 Elysium 主网 Factory、Hook 和 Buyback 运行时代码哈希与 Stands 部署清单一致。该版 Hook 在实际收取手续费时写逐笔流水，并按 `launchId` 累计项目应付额。带开盘开关的新部署须按以下接口重新联调。 [Stands 部署清单](../Stands-latest-local/contracts/elysium-custom-launch.json) · [Stands Hook 源码](../Stands-platform-fees/chain/src/custom/CustomLaunchHook.sol)

| 要核验的数据 | 读取方式 |
| --- | --- |
| 官方池和项目收款地址 | Factory 的 `getLaunch(launchId)`、`poolKey(launchId)` 及 Hook 的池注册信息。校验网络、Factory、Hook、PoolManager、完整 PoolKey、PoolId、ECHO 和项目收款地址 |
| 成交序号 | Hook 的 `feeCount(launchId)` 给出最新序号，按该发行的 1、2、3……处理 |
| 成交钱包、时间、方向、毛额、归属参数、项目费 | `feeRecords(launchId, sequence)` 返回 `trader`、`at`、`buy`、`grossHype`、`projectFee`、`referral` |
| 归属参数编码 | Stands 官方 Router 的买入 `hookData = abi.encodePacked(REFERRAL_TAG, uint256(machineId))`。空参数或 0 表示本笔未指定候选机器 |
| 资金到账 | `projectDue(launchId)` 查待划付额。任何地址可调用 `collectProjectFees(launchId)`，款项由 PoolManager 汇给发行时锁定的 `RewardsVault` |
| 对账与展示 | `TradeFees` 事件同时给出总手续费、项目份额和 Stands 份额，`ProjectPaid` 记录划款。事件供索引，合约以可读链上状态结算 |

官网让连接钱包直接调用 Stands 官方 Router，取该 Router 的 `msgSender()` 作为成交账户。其他 Router 的流水可能只有 `trader = address(0)`，这种成交保留公共份额和项目份额，按普通交易处理。通过共享执行地址调用官方 Router 的集成，流水身份是执行地址，识别其背后的用户需额外的 Stands 身份协议。

当前归属参数承载候选机器编号。官网沿用 Router 的最小收到与截止时间保护，归属与返现以成交时的链上条件为准，报价页按最新状态预估。如果需要把「预期归属」或「最低返现」写成成交回滚条件，需要 Stands 支持扩展参数并在成交时验证。若要求每笔成交同一交易内资金到账并可领，则需要 Stands 提供认证逐笔回调及原生 HYPE 同步划付接口，当前通用模式按累计划款结算。 [Stands Hook 的 Router 与划付逻辑](../Stands-platform-fees/chain/src/custom/CustomLaunchHook.sol#L244) · [Uniswap v4 Hook 接口](https://developers.uniswap.org/docs/protocols/v4/concepts/hooks)

### 4.2 池级开盘

Echotill 首发使用 Stands 的池级开盘开关。Stands 本地合约已有以下接口。主网开盘与 LP 由 Stands 发行流程处理。Echotill 在绑定时使用正式发行回执识别 Factory 和 Hook，并核验池和结算接口。 [Factory 开盘源码](../Stands-platform-fees/chain/src/custom/CustomLaunchFactory.sol#L242)

| 操作 | Stands Factory 接口 |
| --- | --- |
| 创建待开盘池 | `createPending(config, deadline)` 由白名单发行钱包签名。同笔发行 ECHO、建立官方池并注入单边 LP，池保持待开盘 |
| 读取状态 | `tradingOpenedAt(launchId)`。已登记的发行返回 0 表示待开盘，正值为实际开盘区块时间 |
| 开盘 | 原发行钱包调用 `openTrading(launchId, 0, deadline)`，发送 0 HYPE，进入已开盘状态并发出 `TradingOpened` |

Hook 在 `beforeSwap` 按 `PoolId` 校验开盘状态。开盘前，官方 Router 和其他直接访问同一官方池的买卖均回滚，成交序号及手续费应付额为零。该开关只执行一次从待开盘到已开盘的切换。首 60 秒的买入限额从实际开盘时间计算。 [Hook 开盘检查](../Stands-platform-fees/chain/src/custom/CustomLaunchHook.sol#L174) · [Uniswap v4 PoolManager](https://github.com/Uniswap/v4-core/blob/main/src/PoolManager.sol#L173-L204)

项目钱包先完成 `RewardsVault` 的绑定。开盘操作在读链确认绑定成功、同一官方池仍待开盘、流水为空后才提交。当前 Stands 本地开盘权限由 Factory 按原发行地址校验。官网读取链上开盘状态，确认开盘后启用交易。公共奖励在累计点亮 16 台机器时启动。

### 4.3 金库同步

1. **成交。** Stands 给官方池每笔有手续费的成交分配序号。Hook 在 PoolManager 内持有手续费对应的 HYPE 提款凭证，80% 记入该发行的 `projectDue`，20% 记入 Stands 的 `buybackBudget`。这个步骤从首笔成交开始运行。归属起止时间按该笔链上成交时间计算。
2. **划款。** 金库或公开同步器调用 Stands 划付。核验 `projectDue(launchId) == 0` 后记录当时的 `feeCount` 为已划款上界。第三方提前发起划付也适用，因为收款地址固定。按真实流水逐笔增加保留资金，并校验原生 HYPE 余额覆盖已记负债和本笔项目费。
3. **同步。** `sync(maxSteps)` 从上一游标继续处理已划款的成交，以及 NFT 铸造、转让的顺序检查点。允许任意账户触发，后台按批执行。每个成交序号只处理一次。单纯转入 HYPE 不产生分账权益。
4. **领取。** 金库按钱包汇总，领取只处理调用钱包的账本。待同步金额由索引器按同一顺序估算，链上可领取金额以 `pendingOf(account)` 为准。

每次铸造或转让，由已绑定的 `MachineNFT` 在同一笔交易内通知金库，记录当时的 `feeCount`、区块时间和变更前后地址。检查点排在该序号成交之后、下一笔成交之前，同一序号下按实际变更顺序处理。金库只接受绑定的 `MachineNFT` 写入所有权检查点，重放时使用结算游标上的机主和权重。例如第 120 笔后转手，第 120 笔的机主佣金归旧主，第 121 笔起的机主佣金归新主，即使这些手续费一次划付。机器转让本身只追加检查点，历史同步可分批完成。

公共奖励用全局每单位权重指数记账。重放所有权变化时先结清原有权重累积的奖励，再迁移权重。每个钱包的整数奖励和小数余额随钱包结转，全局舍入尾差单列保留。领取和所有权变更均不需要遍历钱包的机器清单。

### 4.4 公共奖励启动

**已确认的首发参数** 累计点亮 16 台机器即启动公共奖励，持有钱包数量不限。开盘积累的公共 HYPE 用 60 分钟线性释放。启动门槛与释放时长由部署脚本锁定。

1. 达标前，普通买卖的 2.2% 和归属买入的 1.2% 公共份额进入待释放池。机主佣金和买家返现按成交记账。
2. 金库按检查点更新亮机数与各钱包权重。以第 16 台机器点亮时的链上时间启动释放。每段按该段有效的亮机权重分配，随后点亮的机器从点亮时开始参与剩余释放。释放进度与已到账同步的可领取金额分别展示。
3. 达标后，金库逐笔结算新成交，按成交发生时已点亮机器的机型权重分配公共奖励。此前积累的公共池继续按已定时间释放。

启动池累计释放额为启动时锁定的池总额乘以启动后经过秒数除以 3,600，时间比例封顶 100%，按最小单位向下取整。同步推进至每笔成交或所有权检查点时，先用此前的权重结算截至该时刻的增量，再应用新的权重或启动状态。同步追平成交与所有权后，可将释放时钟推进至当前区块时间。转手前已分配的权益保留在旧主钱包，Stands 晚划款时按原时间补算。 [线性释放曲线参考](https://docs.openzeppelin.com/contracts/5.x/api/finance#VestingWallet)

## 5 玩家规则

### 5.1 点亮与稀有度

钱包持有的每枚完整 ECHO 对应一个可点亮暗机位。暗机位是余额对应的资格。授权 `MachineNFT` 后，`light()` 同一笔交易调用 `ECHO.burnFrom(player, 1e18)` 并铸造一台 ERC-721，铸造失败会回滚销毁。Stands 当前模板使用 `ERC20Burnable`，同模板样本可读到 `burn` 与 `burnFrom` 入口。正式联调须验证扣除授权和钱包余额，并验证 `totalSupply()` 确实减少 `1e18` 个最小单位。 [Stands 代币模板](../Stands-platform-fees/chain/src/custom/CustomLaunchFactory.sol#L33) · [ERC-721](https://eips.ethereum.org/EIPS/eip-721)

| 机型 | 稀有度 | 编号配额 | 公共奖励权重 | Stands IPFS 图片 |
| --- | --- | ---: | ---: | --- |
| Counter 柜台型 | 普通 | 2,048 | 1.00× | `ipfs://bafkreifrmrk3mtaxx7xrjuj4qtjgowlqem53sszfvh4aoepej7jcsiseyq` |
| Relay 中继型 | 进阶 | 1,024 | 1.25× | `ipfs://bafkreicu3dklndopvocjknkpyht7lek2ab55g3mruutxzjtsr7dkwy5ddq` |
| Duplex 双联型 | 稀有 | 640 | 1.75× | `ipfs://bafkreidctpyi645numtbgvkw6exno2siii2t7w4vurvvubj52u345v6rgu` |
| Vault 金库型 | 史诗 | 320 | 2.00× | `ipfs://bafkreib4t42d4g35oxbwa436hhoxsld7ywrx7vp6mpubuzxbpipmpdvhha` |
| Archive 档案型 | 传说 | 64 | 3.00× | `ipfs://bafkreies6v24q3v5ueumvxkibe7uy3uswv7bnpwfxq73yzhkq2r65zqwoi` |

机器编号从 1 到 4,096，按既有确定性排列 `((id - 1) * 2285 + 3352) % 4096` 映射到表中的机型区间。剩余占比按未分配编号计算。权重只影响公共 HYPE，归属佣金按单笔费率计算。机型和权重随 NFT 转让。

五张 768 × 768 WebP 原图已固定到 Stands IPFS。每台 NFT 的元数据 `image` 按机型使用表中的 URI，编号和权重随各自的元数据记录。

### 5.2 首单与复购

| 场景 | 结算 |
| --- | --- |
| 无有效归属，从亮机链接成交，扣费前买入至少 0.1 HYPE | 当笔开始归属，支付机主佣金和买家返现，固定期限 30 天 |
| 首单低于门槛、直接买入或候选机器无效 | 按普通买入处理，可在之后通过有效链接完成首单 |
| 有效期内回官网买入，包括小于 0.1 HYPE 的复购 | 沿用原机器，复购不续期，换链接仍按原机器 |
| 达到原到期时间 | 直购按普通买入处理，可通过机器链接重新达到首单门槛开启 30 天 |
| 买家就是成交时的机主 | 当笔按普通买入处理，已有归属原到期时间照常计算 |
| 卖出 | 参与公共奖励分账，归属记录照常计时 |

归属绑定机器编号。机器转手后，剩余有效归属带来的新佣金和新公共奖励归新主。转手前已赚取的佣金、返现和公共奖励保留在各自钱包，包括当时尚待同步的权益。

### 5.3 市场

挂牌默认 7 天，最长 30 天。挂单时机器留在卖家钱包，卖家授予市场转移权限。成交验证当前机主、授权、所有权版本、挂单 nonce、价格和到期时间，买卖双方须为不同地址。先消费挂单，再原子交割 ERC-721 和卖家应收。市场费 0%，卖家可累计后一次领取全部售款。钱包直转同样更新所有权版本，已失效挂单不会因机器转回原钱包而恢复。

## 6 开发边界与发布顺序

| 可独立开发和部署 | 正式发行后需验收 |
| --- | --- |
| ERC-721、机型与权重、点亮入口，使用兼容的模拟 ECHO 测试销毁回滚 | 正式代币的 decimals、授权、`burnFrom` 和供应量差值 |
| 归属、分账、所有权顺序检查点、资金覆盖、一键领取，用模拟 Hook 跑完整数据流 | 正式 Factory、Hook、Router 和 PoolManager 身份，`feeRecords`、`collectProjectFees` 与项目收款方，交易账户和归属参数传递 |
| 非托管市场、成交与取消、卖款领取、合约权限 | 首发 4%/4% 及 80/20、正式发行处于待开盘状态 |
| 钱包账本、机器市场和索引对接层 | 以正式官方池跑报价、买卖、首单/复购、真实划款、点亮、转手与领取的端到端验收 |

1. **发行前。** 用项目管理员钱包依次部署 `RewardsVault`、`MachineNFT` 和 `FixedPriceMarket`，取得收款金库地址。此步骤独立于 Stands 的部署清单、LP 和迁移规则。
2. **Stands 创建。** 白名单钱包用 `createPending` 填 4,096 ECHO、买卖各 4%、项目金库分成 80%，收款地址填 `RewardsVault`。按 60 HYPE 目标 FDV 和单边 LP 核对预览。从确认的 `LaunchCreated` 读取 Factory、正式代币和 `launchId`，用 Factory 读取 PoolKey。
3. **绑定并验收。** 项目管理员钱包在官方池待开盘时单签绑定正式 ECHO 和官方池。核验正式结算来源、收款地址、费率、开盘状态和空流水。官网完成同一官方池的配置，待开盘时展示状态。
4. **链上开盘。** 原发行钱包提交 `openTrading(launchId, 0, deadline)` 并等待确认。官网读到实际开盘时间后启用买卖。金库从开盘后首笔有手续费的成交开始对账，达成公共奖励门槛前将公共份额纳入待释放池。

开盘验收覆盖建池后买卖回滚、非发行钱包开盘回滚、合法开盘状态与时间、重复开盘回滚、首 60 秒限额和首笔成交分账。奖励验收覆盖有效归属买入、普通买入和卖出的逐笔资金守恒，0.1 HYPE 边界、30 天到期、未知钱包、失败成交、重复同步、第三方先划款、同一钱包点亮 16 台即可启动、启动池释放和中途转手、NFT 销毁原子性、挂单失效和重复提现。

## 7 玩家端与索引

| 页面 | 首发功能 |
| --- | --- |
| 首页 `/` | 展示点亮、公共奖励和邀请玩法、启动门槛进度、待释放 HYPE，以及累计交易、亮机、奖励与复购数据 |
| 交易 `/swap` | 链上开盘状态、官方池买卖、买够点亮、余额、最低收到、手续费、价格影响、预估返现、Gas 和链上回执 |
| 我的机器 `/desk` | 查看亮机和暗机位、按状态筛选、点亮、分享、查看详情、挂牌、领 HYPE 和领市场售款 |
| 机器 `/m/{id}` | 分享落地页和归属买入，展示机型、机主、近 30 天成交与佣金、活跃归属和挂牌状态 |
| 市场 `/market` 与稀有度 `/rarity` | 按编号、稀有度和价格查看挂单，按机型展示发行配额、权重和未点亮编号 |
| 规则 `/rules` | 给玩家解释玩法、费用、归属、领取和转手，合约地址和链上验收清单单列 |

PC 和 H5 共用规则，默认英文并支持中文切换。默认滑点 1%，官网上限 5%，交易报价有效期 5 分钟。索引按链 ID、交易哈希和日志序号幂等入库，遇链重组回滚后重放，按官方池与成交序号核对资金及归属。钱包领取和市场成交签名前直接读链校验。

## 8 竞品参考

Elysium Machines 的公开规则将整枚代币映射到暗机，销毁代币后成为永久 ERC-721。亮机按权重获得公共 HYPE。其 Desk 提供一键领取，前端调用 `claim(uint256[])` 传入机器编号。其公开规则把未领公共奖励随 NFT 交给新持有人。Echotill 按钱包领取，已赚佣金归成交时的机主，公共奖励按各次分配时的持有权重归账。 [Elysium Machines 规则](https://elysiummachines.xyz/docs/) · [Desk](https://elysiummachines.xyz/desk/) · [Desk 链上接口](https://elysiummachines.xyz/assets/live.320e202cb5.js)
