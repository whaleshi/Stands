# Elysium 合约 ABI 接入

交付来源：`Stands-Contracts-Keeper-2026-11-03`。仅导入公共部署资料与完整 ABI，未导入私钥、Keeper 数据库或启动 Keeper。ABI 文件校验值见 `contracts/abi-manifest.json`。

## 公共部署

- 网络：Elysium，chain ID `99901`，原生 HYPE，18 decimals。
- 原 RPC 当前本机超时；以交付包 `https://rpc.eleos.fun` 为主，保留 `https://rpc.thekleos.xyz/rpc` 备用。
- 原始公共清单：`contracts/elysium.json`，包含固定创世哈希、8 个核心地址与字节码哈希。
- 索引配置：`contracts/deployment.json`，从 `290193` 扫描，2 个后继区块确认，完整事件 ABI，自动发现 Token / LPVault。
- 浏览器和服务端共享注册表：`src/lib/contracts.ts`。请求、模拟、交易与回执适配：`src/lib/stands-client.ts`。

运行 `npm run contracts:check` 只读核对链 ID、创世哈希、8 份字节码、核心绑定和 EIP-712 摘要，不创建钱包客户端、不签发凭证、不发送链上交易。

## 四个服务

1. 前端：`npm run dev`，本地 `http://localhost:5173/`。生产构建由 Nginx 提供静态文件。
2. API：`npm run api:dev`，钱包认证、X OAuth、身份凭证、元数据和只读快照。
3. 索引器：`npm run indexer:start`，写入独立 PostgreSQL，确认/幂等/重组回滚。
4. Keeper：独立交付和运行，不由此前端项目启动。原实例仍在原运行机运行；迁移时协调旧实例及其持久化交易状态。

前后端配置统一 `.env`。先执行 `npm run indexer:migrate`；不要以旧的空 `deployment.example.json` 覆盖已交付的实际清单。

## 用户写操作

- 创建：`Factory.createToken`，自主模式 targetXId=0，邀请模式使用已查询的 X ID。百分比转换为整数 bps，所有链上数量和 ID 使用 bigint/十进制字符串。先模拟、用户钱包发送，再等待成功回执及 `LaunchCreated`，从事件获取 launchId。图片、描述、项目链接在确认后由已登录的链上创建者保存到 `stands_token_metadata`，不假定 Factory 会保存这些字段。元数据失败保留草稿，并明确区分交易已成功。
- 首买：确认弹窗不再要求手填最低接收数量。Factory 要求带首买时 `firstBuyMinOut` 非零，因此默认传最小有效原始单位 `1`（不提供有效的首买滑点下限）；无首买传 `0`。保留整笔创建模拟和短 deadline，SDK 调用方仍可显式指定更高的下限。
- 交易：读取 `Factory.poolKey`，以实际钱包 eth_call 模拟 `Router.quoteExactInput`，以 bigint 计算最低到账。报价本身不发交易。卖出时仅向 Router 授权本笔数量，授权成功后再模拟并发送 swap。只在成功回执后展示交易完成。
- 站台：先签名登录并完成 X OAuth；服务端根据登录会话和数据库已验证身份读取链上 targetXId，签发 EIP-712 Endorsement。客户端提交确认交易，检查 `EndorsementConfirmed`。第一次确认永久锁定收款钱包，网站没有迁移入口。
- 领取：调用 `Revenue.claimFees`，验证成功回执和 `FeesClaimed`。合约按调用钱包汇总创建者和站台者已归属份额，金额不由前端指定。领取不要求重新 OAuth；已归属的钱包权益独立于网站当前 X 绑定。
- 回执等待 inclusion + 2 个后继区块（viem confirmations=3），与本地默认确认快照一致。

桥和第三方市场终端路由不在这次 Stands ABI 接入范围；不把这些合约当成任意外部代币的路由。

## 站台签名配置

`.env` 预留 `STANDS_IDENTITY_SIGNER_KEY=`，默认空，不会生成或猜测密钥。必须与链上当前 `Access.identitySigner()` 匹配，且 `identitySigningEnabled()` 为 true。可由管理员先在链上配置专用签名地址，再安全配置其密钥；密钥永远不能加 VITE_ 前缀。

`POST /api/auth/endorsement` 只接受 launchId；必须有效签名登录、同源 Origin、正确 CSRF、15 分钟内的钱包验证和已完成 OAuth 的数据库绑定。即使客户端提交 xId / recipientWallet 也不会采用，签名钱包固定取会话地址，X ID 固定取服务端绑定。

凭证严格采用交付类型：

```text
Endorsement(uint256 launchId,uint256 targetXId,address recipientWallet,uint256 nonce,uint256 deadline,uint256 signerEpoch)
```

域为 StandsRevenue / 1 / 99901 / Revenue 实际地址；随机 256-bit nonce，链上时间 + 300 秒期限，读取当前 signerEpoch。合约验证签名、调用钱包、targetXId、nonce、期限、epoch 和首次确认状态。

目前没有配置签名密钥，因此站台凭证接口会明确返回 `endorsementSignerNotConfigured`，不会绕过身份核验或伪造成功。网站 X 绑定不等于已在链上站台。

## 读取与索引边界

默认 API 使用交付部署的真实链上快照，不再要求额外 projection module。读取 Factory 和 Revenue 的发行/归属/已领/待领状态，以及真实 ERC-20 钱包余额；元数据来自已认证创建者，X 资料来自独立账号表。

索引完成初始同步后，快照固定到已确认的规范游标区块，对照区块哈希；从真实 Transfer / FeeCredited / BuybackRouted / CreationBuy 构建持有人、分账路由及首买信息。核心范围日志和动态 Token/LPVault 日志均与捕获的区块哈希核对，回滚时原子删除孤块事件和游标。

HYPE/USD 参考汇率由浏览器直连币安 `avgPrice?symbol=HYPEUSDT`，所有页面共用一次请求，每 5 分钟刷新；后端不请求、不计算美元价格。换算使用 BigNumber，完整价格字符串保存在全局缓存。

已从官方 PoolManager 的 Initialize / Swap 事件提供原始价格与成交数据；前端按 sqrtPriceX96 反算 HYPE 单价，结合全局币安汇率计算市值，按区块时间计算真实 1h/6h/24h 成交额与涨跌幅。成交额使用池内 HYPE 变化绝对值，不含 Hook 另收费用，首买对应 Swap 只计一次。

详情图表使用真实初始化与 Swap 价格，支持折线、2 分钟 OHLC 和成交量；无成交的区间保持上次价格、成交量为 0。历史 HYPE 价格统一按当前币安 HYPE/USDT 参考价折算，未冒充历史美元汇率。成交记录通过同笔交易的代币结算 Transfer 核对买入收币地址或卖出支付地址，并显示真实 Hook 手续费与交易哈希。官方锁定 LP 的流动性、范围参数由 Vault 提供，前端计算其本金资产及当前估值；不把 PoolManager 的全局 HYPE 余额当成单池余额。公开事件已可通过 `/api/events` 读取。平台币管理员发行与独立 Keeper 管理 UI 不在普通用户接入中。

## 验证

```sh
npm run contracts:check
npm run typecheck:server
npm run test:integration
npm test
npm run build
node checks/contracts-ui.mjs
```

SDK 测试覆盖超安全整数 X ID、费率单位、报价仅模拟、精确 Router 授权、错误链、失败回执、签名身份/域/nonce/epoch、真实事件持有人和分账。数据库测试覆盖未登录/未绑定/CSRF 防护、索引新币及先于发行事件的 mint 日志、错误区块日志回滚。浏览器使用独立测试钱包与受控 RPC，明确拒绝发送交易，验证取消后不会显示成功。尚未用用户钱包在公共链发送创建/买卖/站台/领取交易。

## 钱包交易 RPC

`VITE_RPC_URLS` 用于应用读取和模拟；`VITE_WALLET_RPC_URL` 用于向钱包添加网络，默认 `https://rpc.eleos.fun`，chain ID 为 99901。页面配置不会自动替换钱包已经保存的同链 RPC。

若钱包报 `Kleos relay: only Kleos, ElysPump and BOXA trades are relayed`，代表交易被其 RPC 的转发策略拒绝。确认弹窗仅显示明确原因，不提供修改钱包 RPC 的操作入口。某些钱包会保留已有配置，需要在钱包网络设置中手动将 RPC 改为 `https://rpc.eleos.fun`，链 ID 保持 99901。


## 交易成功后的刷新

钱包交易回执每 1 秒检查一次，首次上链且 `status=success` 即显示成功，不等待索引器或图片资料保存。交易后的快照携带 `minBlock=<回执区块>`，直接读取该区块或更高的实际合约状态，并主动刷新钱包余额。普通后台刷新不能以较旧的区块覆盖新状态。

索引器仍保留原确认深度。快照区块领先确认游标时，事件历史、持有人和平台归集统计保持未知，直到索引器追平；不会用不完整事件计算财务汇总。创建成功后的“查看代币”在真实代币数据返回后开放，避免跳到未同步的详情页。
