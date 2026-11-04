# Stands 基础设施接入

参考目录：`ayoo/lib/api.ts`、`ayoo/lib/wagmi.ts`、`ayoo/providers/web3-provider.tsx`、`ayoo/indexer/src/` 和 `ayoo/scripts/deploy.sh`。保留 React/Vite 前端，不迁移到 Next.js；基础设施使用相同的 wagmi/viem、RainbowKit、PostgreSQL、PM2 和同源 API 模式。

## 已实现与边界

- 钱包：真实 injected 钱包连接、重连、断开、账户切换、目标链余额查询、网络切换。配置 WalletConnect project ID 后开放 ayoo 同类的钱包菜单（Bitget、Binance、OKX、MetaMask、Rainbow、WalletConnect）。未配置时仍通过 RainbowKit 选择浏览器钱包，不使用假的 project ID。未连接时直接打开 RainbowKit 选择钱包；连接后保留项目原钱包面板，展示真实地址、余额、复制与断开。切换网络使用 RainbowKit 官方弹窗。
- API：集中请求层、同源 `/api`、超时、取消请求、错误 envelope、响应校验。开发 Vite 代理到服务端，生产 Nginx 代理。
- 索引：独立 PostgreSQL 表，按 deployment 隔离；配置中的合约地址范围扫描；RPC fallback、链 ID 核对、确认数、事务性游标、幂等日志、128 个区块检查点、链重组回滚、进程锁和配置指纹。bigint 在事件 JSON 中保存十进制字符串。确认数必须至少为 1。
- 部署：独立配置模板、PM2 API/索引进程、Nginx 示例、带锁的版本目录部署、校验后迁移/重载、健康检查后切换静态目录。

已导入 `Stands-Contracts-Keeper-2026-11-03` 的真实 Elysium ABI 和部署清单，接入创建、报价/交易、站台凭证与领取；完整接口、签名配置、已验证内容和剩余行情边界见 [合约接入](CONTRACTS.md)。索引器自动发现 Factory 新建 Token / LPVault，不再需要手工追加新币地址。Keeper 独立运行，本项目不会另起 Keeper。

## 本地运行

Node.js 22+，PostgreSQL 16+（数据库名称请独立于 ayoo）。环境模板默认 `live`，网络已配置为 Elysium（99901），主 RPC 为 `https://rpc.eleos.fun`，原地址保留备用。

```sh
npm ci
cp .env.example .env
```

部署地址和起始区块已由交付清单提供；填写自己的数据库、OAuth、签名服务配置。前后端统一读取 `.env`；`VITE_*` 是浏览器公开配置，其余凭据仅由服务端使用，不读取 ayoo 的私密 env。`.env*`、本地数据库、测试状态都已加入忽略。

```sh
npm run indexer:migrate
npm run api:dev
npm run indexer:start
npm run dev
```

以上三个服务分别在终端运行。API 默认绑定 `127.0.0.1:3001`。前端 `/api` 由 Vite 代理，生产使用 Nginx。

- `VITE_DATA_MODE=demo`：保留原有本地演示和原业务测试，钱包/余额也是演示数据。
- `VITE_DATA_MODE=live`：读取真实钱包与服务，不读取 `stands-release-v2` 的演示资产，也不会用示例 HYPE 汇率、合成图表或持有人填充真实详情。缺少链 ID 或 RPC 会在启动/构建时报错。

修改 `VITE_*` 后重启开发服务或重新构建。WalletConnect project ID 是公开客户端标识，需要在自己的 Reown 项目中允许站点域名。

## API 约定

成功：`{ "success": true, "data": ... }`。
失败：`{ "success": false, "error": { "code": "..." } }`。

行情接口只读 GET；账户认证接口支持受 Origin/CSRF 保护的 POST，详见 [账户接入](AUTH.md)。不提供未经身份验证的账本写入接口，不启用任意来源 CORS。

| 路径 | 数据 / 当前状态 |
|---|---|
| `/api/health` | chainId、deploymentId、indexedBlock、updatedAt、projectionReady |
| `/api/events?address=0x...&limit=50&before=123:4` | 原始/已解码事件，按区块和 logIndex 倒序的稳定分页 |
| `/api/tokens` | 首页卡片摘要：标识、发行模式、费率、收入、24h 原始价格/成交量统计；不包含详情及交易历史 |
| `/api/tokens?view=markets` | 行情列表需要的 1/6/24h 统计、持仓汇总和 LP 参数 |
| `/api/tokens/:tokenAddress?address=0x...` | 仅当前代币详情；不附带 K 线或成交明细 |
| `/api/tokens/:tokenAddress/chart` | 当前代币图表用价格和成交量序列；不包含交易地址、手续费或交易哈希 |
| `/api/tokens/:tokenAddress/trades?page=1` | 每页固定 10 条成交；返回 `pagination` 和 `anchor` |
| `/api/tokens/:tokenAddress/holders` | 当前代币持仓列表 |
| `/api/portfolio?address=0x...` | 当前钱包创建、受邀、领取或按 Transfer 事件持有的代币和历史记录 |
| `/api/platform` | 平台汇总数据 |

交易记录第二页起携带第一页返回的 `anchor`，固定本轮翻页的起点，避免新成交造成重复或跳行；返回第一页后恢复显示最新成交。原 `/api/snapshot`、`/api/launches/*` 和 `/api/wallets/*` 已移除。

前端共享一个 React Query 客户端，业务只读查询每 2 秒刷新，按页面、代币地址、钱包和页码隔离缓存。未打开的页面停止轮询；交易成功后立即失效关联缓存，并按回执区块刷新当前代币。认证、上传和交易操作仅由用户触发，不轮询写入。

Binance HYPE/USD 均价由浏览器全局请求，每 **5 分钟**更新一次；其缓存不受业务数据 2 秒轮询影响。后端不请求 Binance、不计算美元价格；前端使用 BigNumber 计算。

## 生产部署

新建独立服务目录和数据库。不要直接复制 ayoo 的 `.env.local`、`.deploy.env` 或私钥。

1. 服务端安装 Node.js 22、PostgreSQL、PM2、Nginx、flock，并创建独立 stands 数据库。
2. 将私密服务配置保存到 `/var/www/stands/shared/.env`，限制文件权限；示例见 `.env.example`。
3. 本地配置 `.env` 的真实链、RPC、API、可选 WalletConnect ID；填写真实 `contracts/deployment.json`。
4. 从 `.deploy.env.example` 创建 `.deploy.env`，填写自己的服务器和独立路径，预先核实 SSH host key。
5. 配置 `deploy/nginx.conf` 的域名、路径与 HTTPS，API 端口应与 Nginx 一致。
6. `npm run deploy -- all`。也可 `web`（静态前端 + API）或 `indexer`（索引进程）。脚本只传递明确允许的源文件与构建，不传本地 env。

脚本不部署合约，不连接 ayoo 生产数据库，不执行清表。迁移为新增 `stands_*` 表。新构建和服务校验通过后才执行迁移；API 健康通过后才切换静态 current 链接。**PM2 服务重载后健康失败时不会自动回滚服务**：保留旧静态站点，需将 PM2 恢复到上一个版本的 ecosystem 配置。旧 releases 会保留，按部署记录人工回滚或清理。

## 验证

```sh
npm test
npm run typecheck:server
npm run test:integration
npm run build
```

集成测试会在有 `initdb` / `pg_ctl` 的机器上创建临时、仅回环地址监听的 PostgreSQL，结束后销毁。覆盖真实 SQL、事务回滚、索引去重、重组、互斥、游标分页；缺少 PostgreSQL 时显式跳过数据库组。浏览器脚本 `checks/live-wallet.mjs` 使用本地模拟 EIP-1193/RPC 检查真实连接器流程（不使用真实资金），需先按脚本中测试链配置在 4174 启动 Vite。

依赖说明：为兼容 ayoo 使用 RainbowKit 2 / wagmi 2。当前 npm audit 报告该钱包栈的间接依赖存在已知告警（含 high）；同版本范围内 `npm audit fix` 无法全部修复。未强制跨主版本替换 SDK。正式上线前应评估钱包 SDK 升级及其兼容性，使用 `npm audit` 查看当前锁文件报告。

本次本地验证：24 项原业务用例通过；7 项集成测试通过（PostgreSQL 组实际执行，无跳过）；原 11 组浏览器工作流及 80 个屏幕/语言/主题组合通过，无页面错误；真实钱包连接器的模拟 RPC 浏览器测试覆盖连接、余额、账户切换、网络切换、断开和防止演示资产/写入进入真实模式。前后端类型检查、生产构建、部署脚本语法与 PM2 配置检查通过。没有访问生产数据库、向真实钱包发起交易或执行远程部署。

钱包对齐 ayoo master：使用 `getDefaultConfig`、Installed/Popular 钱包分组及黑色主题；未连接时使用 RainbowKit Connect Modal；已连接时保留项目原钱包面板；切链使用 Chain Modal，不使用 RainbowKit Account Modal。本地 WalletConnect 公开 Project ID 复用 ayoo 的本地配置，仅保存在被忽略的 `.env`；部署时请配置自己允许当前站点域名的 Project ID。


真实模式已移除模拟数据预览入口，只读取索引 API；无链上投影时展示空列表或服务状态。创建表单与真实 X 查询保持开放，创建、交易与领取已按实际 ABI 接入；站台需额外配置身份签名密钥。

## 钱包余额与 Multicall

钱包连接后，HYPE 余额、代币 `balanceOf` 和手续费 `claimable` 由浏览器通过 Multicall3 批量读取，使用 React Query 每 5 秒刷新，交易确认后立即刷新，按链、钱包和代币列表隔离缓存，切页及刷新期间保留最近成功的余额。断开连接或网络不匹配时停止读取；单项读取失败不会伪造为零。API 不再调用用户 `balanceOf` 或 `claimable`，资产目录仅按已入库的 Transfer 记录筛选。

Elysium 的 Multicall3 地址为 `0xcA11bde05977b3631167028862bE2a173976CA11`，已验证代码存在且 aggregate3 调用成功。公共合约读调用在 10ms 内按相同区块自动合并，按 8192 字节拆批。带钱包账户的交易模拟保持直接调用，避免改变 msg.sender；读取事件、区块和回执仍使用对应 RPC 方法。

## 与 ayoo 一致的索引 / 查询分层

市场接口已改为只读数据库业务表。采集、事件处理、静态信息缓存、事务和重组恢复见 [索引器说明](../indexer/README.md)。`npm run indexer:migrate` 升级表结构后，启动索引器会自动初始化旧日志的业务表；也可执行 `npm run indexer:rebuild`。历史日志只回填缺失的区块时间，不从部署区块重新扫描。
