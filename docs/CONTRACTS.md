# Elysium 合约 ABI 接入

交付来源：`Stands-V2-Deployed-Handoff-2026-11-04`。仅导入公共部署资料与完整 ABI，私钥及 Keeper 数据库仅在运行环境配置，不进入 Git。ABI 文件校验值见 `contracts/abi-manifest.json`。

## 公共部署

- 网络：Elysium，chain ID `99901`，原生 HYPE，18 decimals。
- 原 RPC 当前本机超时；以交付包 `https://rpc.eleos.fun` 为主，保留 `https://rpc.thekleos.xyz/rpc` 备用。
- 原始公共清单：`contracts/elysium.json`，包含固定创世哈希、9 个部署地址（含 Boxa 适配器）与字节码哈希。
- 索引配置：`contracts/deployment.json`，从 `361899` 扫描，2 个后继区块确认，完整事件 ABI，自动发现 Token / LPVault。
- 浏览器和服务端共享注册表：`src/lib/contracts.ts`。请求、模拟、交易与回执适配：`src/lib/stands-client.ts`。

运行 `npm run contracts:check` 只读核对链 ID、创世哈希、9 份字节码、核心绑定和 EIP-712 摘要，不创建钱包客户端、不签发凭证、不发送链上交易。

## 四个服务

1. 前端：`npm run dev`，本地 `http://localhost:5173/`。生产构建由 Nginx 提供静态文件。
2. API：`npm run api:dev`，钱包认证、X OAuth、身份凭证、元数据和只读快照。
3. 索引器：`npm run indexer:start`，写入独立 PostgreSQL，确认/幂等/重组回滚。
4. Keeper：`npm run keeper:start`，独立持久化 SQLite；读取服务端 `KEEPER_PRIVATE_KEY`，`KEEPER_EXECUTE=true` 开启受限执行。保持单实例，不与其他版本共享数据库。

前后端配置统一 `.env`。先执行 `npm run indexer:migrate`；不要以旧的空 `deployment.example.json` 覆盖已交付的实际清单。

## 用户写操作

- 创建：`Factory.createToken`，必填 `metadataURI`（IPFS JSON），自主模式 targetXId=0，邀请模式使用已查询的 X ID。百分比转换为整数 bps，所有链上数量和 ID 使用 bigint/十进制字符串。先模拟、用户钱包发送，再等待成功回执及 `LaunchCreated`，从事件获取 launchId。图片先上传 IPFS，完整资料 JSON 固定后将 URI 传入 Factory；链上 URI 不可修改。确认后由创建者写入数据库缓存，索引器也可从 URI 读取资料。元数据失败保留草稿，并明确区分交易已成功。
- 首买：确认弹窗不再要求手填最低接收数量。Factory 要求带首买时 `firstBuyMinOut` 非零，因此默认传最小有效原始单位 `1`（不提供有效的首买滑点下限）；无首买传 `0`。保留整笔创建模拟和短 deadline，SDK 调用方仍可显式指定更高的下限。
- 交易：读取 `Factory.poolKey`，以实际钱包 eth_call 模拟 `Router.quoteExactInput`，以 bigint 计算最低到账。报价本身不发交易。卖出时仅向 Router 授权本笔数量，授权成功后再模拟并发送 swap。只在成功回执后展示交易完成。
- 站台：先签名登录并完成 X OAuth；服务端根据登录会话和数据库已验证身份读取链上 targetXId，签发 EIP-712 Endorsement。客户端提交确认交易，检查 `EndorsementConfirmed`。第一次确认永久锁定收款钱包，网站没有迁移入口。
- 领取：调用 `Revenue.claimFees`，验证成功回执和 `FeesClaimed`。合约按调用钱包汇总创建者和站台者已归属份额，金额不由前端指定。领取不要求重新 OAuth；已归属的钱包权益独立于网站当前 X 绑定。
- 回执等待首次成功上链（viem confirmations=1，每秒轮询），索引器独立保留 2 个后继区块确认。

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

市场 API 使用索引器维护的业务表，不再在每次请求时读取 Factory、Revenue 或代币合约。事件入库后，processor 同步发行信息、持仓、成交和领取记录；API 查询由同一已确认游标固定的数据库快照。代币静态信息仅在首次发现时读取并缓存。

核心范围日志和动态 Token/LPVault 日志均与捕获的区块哈希核对，回滚时原始事件、业务表和游标在同一事务中更新。钱包余额和可领取金额由前端 Multicall 查询，后端不读取用户余额。详见 [索引器说明](../indexer/README.md)。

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

钱包交易回执每 1 秒检查一次，首次上链且 `status=success` 即显示成功，不等待索引器或图片资料保存。交易后的查询携带 `minBlock=<回执区块>`，只接受已同步到该区块或更高区块的数据库状态，并主动刷新前端钱包余额。普通后台刷新不能以较旧的区块覆盖新状态。

索引器仍保留原确认深度。回执区块领先确认游标时，API 返回 `indexerCatchingUp`，页面保留已有数据或显示加载状态，等待索引器追平，不回退到 RPC 快照。创建成功后的“查看代币”在真实代币数据返回后开放，避免跳到未同步的详情页。
