# Stands 合约开发前技术核验

核验日期：2026 年 11 月 3 日。

官方 V4 核心的静态零 LP 费、永久关闭协议费权限及选定单边仓位参数已通过隔离测试；Elysium 上的底层初始化、加池与原生 HYPE 买卖已通过只读模拟。无需改动路由的交易源 EOA 额度模型已通过 8 项隔离测试，并由用户最终确认用于 D7。它不是最终收币或智能账户用户身份；此前针对最终 recipient 和公开签名的反例保留为定义边界，不再作为当前 D7 的未解决前提。

本轮没有广播交易、没有持久链上部署、没有使用用户钱包或密钥，没有编写 Stands 产品合约。测试使用隔离目录，仓库内仅保存规格、报告和证据摘要。

## 1 本轮执行范围

用户已明确以下事项不阻塞当前工程核验：平台币名称、简称及实际首买金额留到网页创建时填写；外部协议接入后置；不增加历史参考价或额外价格偏离策略；部署地址在合约开发完成后提供，届时再准备部署命令行。

本轮核验采用官方 `v4-core 1.0.2`、`v4-periphery 1.0.3`、Solc `0.8.26`、Cancun。它们可作为后续开发基线；完整 Stands Hook、收费、身份、角色、直付及回购并销毁尚未实现，不能以本报告代替后续业务验收。

## 2 已通过的官方核心核验

隔离项目 `/tmp/stands-v4-verification-20261103` 共 5 项测试通过，0 失败。

| 核验 | 结果 |
| --- | --- |
| 静态 LP 费 0 与 tickSpacing 60 | 官方 PoolManager 正常初始化及加池；静态池不能调用动态改费入口。 |
| 仅 controller 为 0 是否足够 | 不足。保留 owner 时仍能设置新 controller 并开启协议费，反例通过。 |
| 永久关闭核心协议费权限 | 不改官方源码即可实现：从部署起使用 owner=0、controller=0；或已有池费用先清零、controller 清零，再永久移除 owner。 |
| 零 owner 的核心是否仍可运行 | 正常初始化池并运行，不影响独立的 Stands 管理员角色。 |
| D4 实际整数加池 | 使用真实 PoolManager 完成 modifyLiquidity 及本金结算，供给与尾数守恒。 |

复现命令：`forge test --root /tmp/stands-v4-verification-20261103 -vv`。

### 2.1 包来源

已从 npm 官方源取得精确版本 tarball，核验 SHA-512，并与 BLOB 安装目录中的源码、许可证及 package.json 逐文件比较：core 87 个文件、periphery 65 个文件全部一致。

- core gitHead：`59d3ecf53afa9264a16bba0e38f4c5d2231f80bc`。
- periphery gitHead：`60cd93803ac2b7fa65fd6cd351fd5fd4cc8c9db5`。
- 本地 BUSL 文件 SHA-256：`cd5241d8e1afe7098fa0f21059f7153348fdd25dbae5a8383a5f1dd2eb590321`。

证据见 [包来源](v4-package-provenance.json)、[核心结果](v4-core-summary.json) 和 [测试结果](v4-core-tests.json)。

### 2.2 D4 的整数结果

| 项目 | 结果 |
| --- | ---: |
| lower 与 upper | 63180 与 166260 |
| 初始化 sqrtPriceX96 | 322841316281130572655926080369853 |
| liquidity | 246835143372290798123218 |
| 初始发行 raw | 1000000000000000000000000000 |
| 实际入池 raw | 999999999999999999999999767 |
| 尾数 raw | 233 |
| 尾数代币数量 | 0.000000000000000233 枚 |
| 初始化 FDV | 约 60.225574129446195 HYPE |
| 对目标偏差 | 约 +0.375956882410325% |
| 高价区间末端 FDV | 约 1804116.788035216 HYPE |

原生币与代币均为 18 位精度，初始 HYPE 本金为 0。边界初始化 active liquidity 为 0，但仓位已实际注入，首笔买入可跨界成交。233 raw 是本次固定参数下的计算及实际 mint 结果，不代表其他参数的通用常量。尾数永久锁定按已定规则落实。

## 3 Elysium 只读核验

核验公开 RPC：Kleos、Boxa 及 ElysPump；三个端点返回 chain ID 99901，创世哈希一致。Kleos 与 Boxa 捕获到相同最新区块，并完成以下测试。

| 能力 | 结果 |
| --- | --- |
| EIP-1153 临时存储 | TSTORE 与 TLOAD 返回预期值 42。 |
| MCOPY | 返回预期值 123。 |
| CREATE2 | 在 eth_call 临时状态内成功创建预期代码。 |
| 原生 HYPE 及官方核心 | 临时部署核心、边界初始化、单边加池、买入、卖回全部成功，两端结果一致。 |
| 区块与日志 | 历史区块头可读，捕获 17 个区块范围内 139 条日志。 |
| 时间戳 | 探针时间与对应区块头一致。时间规则须使用 block.timestamp。 |

完整模拟在 `eth_call` 的临时状态和余额 override 内运行，结束后不留下任何链上合约或资金变化。模拟使用无 Hook、静态零 LP 费池，结果如下：

- 初始实际入池量与本地整数测试一致，尾数 233 raw。
- 初始 HYPE 本金 0。
- 买入投入 0.1 HYPE，获得约 1657687.626056786129671130 枚。
- 将所得全部卖回，取得 0.099999999999999999 HYPE，池剩 1 wei。
- 组合模拟估算 5857599 Gas，仅对应测试包，不是正式 Stands 部署报价。

### 3.1 RPC 与区块号限制

- ElysPump 部分请求返回 HTTP 429，不能依赖单一公开端点的持续可用性。
- Kleos 对捕获 head 减 128 的历史 eth_call 和 eth_getCode 返回 missing trie node。历史区块头及日志可读不代表 archive 状态可读，生产重放及分叉需另外验证合适的数据源。
- EVM NUMBER 与 JSON-RPC L2 区块号不同。例如同一次探针中 RPC 区块号与 ArbSys.arbBlockNumber 为 279574，而 EVM NUMBER 为 50274165。索引使用 RPC 区块号，时间限制使用 block.timestamp。

证据见 [Elysium 摘要](elysium-summary.json) 与 [原始证据哈希](elysium-evidence-manifest.json)。完整请求及响应保存在 `/tmp/stands-elysium-readonly-verification-20261103`。

## 4 跨路由限购的反例

隔离项目 `/tmp/stands-route-identity-probe-20261103` 最初 11 项测试通过，0 失败。这里包含成功复现此前最终收币解释的反例；后续第 4.4 节另有 8 项交易源模型验证，对应用户最终确认的 D7。

### 4.1 标准 Hook 不知道最终收币人

使用真实官方 PoolManager，分别让 Alice 与 Bob 在相同池状态下，通过同一 Router、同样 swap 参数及 hookData 买入。Hook 看见的 sender、PoolKey、SwapParams、BalanceDelta 和 hookData 完全一致，但 Router 在后续 take 操作选择不同的最终收币地址。

根本原因是标准 swap 回调没有最终 recipient 字段。swap 先将信用记给 Router，Router 在回调结束后通过独立的 `take(currency, to, amount)` 指定收币地址，也可以将信用铸为 ERC-6909 claim 后延迟提取。普通 token transfer 不能通用还原每笔实际买入主体。

因此，在不增加额外结算约束的前提下，不能只靠标准 Hook 同时保证任意现有路由自由调用、按最终钱包累计及真实 Dev 豁免。按 Router 计数会混合用户；相信 hookData 可被伪造；tx.origin 不能作为合约钱包或代付交易的通用钱包身份。

### 4.2 增加签名仍有未解决边界

测试了 EIP-712 授权钱包计数：两个无地址允许名单的 Router 均能传入凭证；普通钱包累计、真实 Dev 豁免、错误签名、重放、错误 pool、方向、金额、chain 及过期校验均按预期工作。

但授权钱包不必是付款人或收币人。反例进一步证明：Bob 可以复制 Dev 尚未使用的公开授权，自己付钱并将币收给自己，使用这一次 Dev 豁免；Dev 原交易随后因 nonce 已用而失败。仅绑定 Router 地址也无法约束同一个 Router 的独立 TAKE recipient。

不能将验签成功写成完整解决。要绑定真实买入行为，仍需可验证的结算入口或钱包执行上下文，或重新明确额度主体与兼容范围。用户已明确拒绝额外入口和第三方终端适配，不得采用这一接入变化。

复现命令：`forge test --root /tmp/stands-route-identity-probe-20261103 -vv`。

证据见 [限购反例摘要](route-identity-summary.json) 和 [Forge 输出](route-identity-forge-output.txt)。隔离测试源码为 `/tmp/stands-route-identity-probe-20261103/test/RecipientIndistinguishability.t.sol`。

### 4.3 官方源码定位

基于已验证的 core 1.0.2 与 periphery 1.0.3：

- IHooks.sol 95 行附近：回调参数没有最终 recipient，hookData 由调用方提供。
- Hooks.sol 256 与 300 行附近：sender 来自直接调用 PoolManager 的地址。
- PoolManager.sol 226 行附近：swap 信用归调用 Router。
- PoolManager.sol 291 行附近：take 后续独立指定 to。
- PoolManager.sol 322 行附近：信用可转为 ERC-6909 claim。
- V4Router.sol 69 与 82 行附近：SWAP 与 TAKE 分为独立 action。

### 4.4 最终确认的交易源 EOA 模型

补充隔离验证共 8 项通过、0 失败。使用源码与原文件字节一致的 BLOB Router 和官方 PoolSwapTest，不增加 hookData、签名或统一入口，Hook 仅将 tx.origin 用作额度统计主体及 Dev 额度豁免标识。机制测试使用缩小的原始单位额度，bundler 情况用本地调用上下文模拟；不等于已在主网 UniversalRouter 或完整 Stands 产品上完成联合验收。

- 普通 EOA 自行发起交易时，跨两个路由共用累计额度；不同交易源各有额度。
- Dev EOA 后续买入可豁免，普通钱包卖出和转出不返还额度，第 60 秒解除。
- 同一 bundler 替两个合约账户执行时，二者共享 bundler 额度；Dev 是合约钱包时，外层发起者不等于 Dev，不获得该豁免。
- Dev EOA 发起交易后把输出交给其他地址，仍按 Dev 豁免处理，证明统计对象不是最终 recipient。

用户已最终确认按普通钱包自己发起链上交易的地址累计限购，Dev 豁免额度但照常缴费，第三方终端无需改动。因此额度主体正式定义为每币的 tx.origin，而不是最终 recipient 或代付、智能账户背后的每个用户。它不用于提款、资金控制、X 身份、站台或管理员授权。此机制已获批准并完成隔离验证；Stands 产品合约尚未实现，完整联合验收仍需进行。

证据：[Origin 摘要](origin-summary.json)、[Origin Forge 输出](origin-forge-output.txt)。摘要保留运行时的候选状态文字，不改写原始测试证据；用户在测试之后已最终确认，当前规则以上文及功能规格为准。复现：`forge test --root /tmp/stands-route-identity-probe-20261103 --match-contract OriginQuotaTest -vv`。源码：`/tmp/stands-route-identity-probe-20261103/test/OriginQuota.t.sol`。

## 5 许可核验

精确 core 1.0.2 包中的 BUSL 文件列明默认转换日期为 2027 年 6 月 15 日或 ENS 指定的更早日期；非生产开发测试与生产部署适用条件不同。官方说明允许通过 Additional Use Grant 获得例外。

本轮未取得能证明覆盖 Stands 自行生产部署的授权依据，不能把本地测试通过、源码来自官方或已有第三方实例当成授权证明。这不阻止当前非生产开发和隔离验证；正式部署时仍须满足所选版本适用许可。

只读查看官方部署列表未发现 Elysium 或 99901 条目；这不证明没有任何第三方实例，也不能单独证明有无适用授权。ENS 的部分键名读取为空同样不构成不存在其他授权记录的证明，不作为通过依据。

参考：[官方许可说明](https://support.uniswap.org/hc/en-us/articles/33829751588109-Uniswap-v4-licensing)、[V4 核心许可证](https://github.com/Uniswap/v4-core/blob/59d3ecf53afa9264a16bba0e38f4c5d2231f80bc/licenses/BUSL_LICENSE)、[官方部署列表](https://developers.uniswap.org/docs/protocols/v4/deployments)。

## 6 当前结论

- 官方包来源、静态零费、永久关闭核心开费权限及 D4 整数仓位核算已通过本地验证。
- Elysium 的必要指令及底层核心加池买卖已通过两个端点的只读模拟；公开 RPC 历史状态和限流能力存在实际限制。
- D7 已最终采用每币交易源 EOA 额度模型，8 项隔离验证通过，保留合约与代付共享 origin 的边界。最终 recipient 识别不是当前要求；不得加入新入口、路由允许名单、特殊 payload、额外签名或第三方适配要求。
- 不增加用户已拒绝的历史价策略，不要求提前提供代币资料或部署地址，外部接入继续后置。
- 后续正式业务合约、Keeper、平台同笔直付、回购并销毁及其联合安全测试仍需开发；生产部署命令在开发完成并收到实际配置后提供。

全部归档文件及隔离测试源码哈希见 [验证清单](verification-manifest.json)。
