# Stands 基础设施接入

参考目录：`ayoo/lib/api.ts`、`ayoo/lib/wagmi.ts`、`ayoo/providers/web3-provider.tsx`、`ayoo/indexer/src/` 和 `ayoo/scripts/deploy.sh`。保留 React/Vite 前端，不迁移到 Next.js；基础设施使用相同的 wagmi/viem、RainbowKit、PostgreSQL、PM2 和同源 API 模式。

## 已实现与边界

- 钱包：真实 injected 钱包连接、重连、断开、账户切换、目标链余额查询、网络切换。配置 WalletConnect project ID 后开放 ayoo 同类的钱包菜单（Bitget、Binance、OKX、MetaMask、Rainbow、WalletConnect）。未配置时仍通过 RainbowKit 选择浏览器钱包，不使用假的 project ID。未连接时直接打开 RainbowKit 选择钱包；连接后保留项目原钱包面板，展示真实地址、余额、复制与断开。切换网络使用 RainbowKit 官方弹窗。
- API：集中请求层、同源 `/api`、超时、取消请求、错误 envelope、响应校验。开发 Vite 代理到服务端，生产 Nginx 代理。
- 索引：独立 PostgreSQL 表，按 deployment 隔离；配置中的合约地址范围扫描；RPC fallback、链 ID 核对、确认数、事务性游标、幂等日志、128 个区块检查点、链重组回滚、进程锁和配置指纹。bigint 在事件 JSON 中保存十进制字符串。确认数必须至少为 1。
- 部署：独立配置模板、PM2 API/索引进程、Nginx 示例、带锁的版本目录部署、校验后迁移/重载、健康检查后切换静态目录。

**目前没有 Stands ABI、目标链参数、合约部署地址或实际 API 服务地址。** `contracts/deployment.example.json` 只是格式模板，不是可用部署。索引器可在 `abi: []` 时保存指定合约的原始日志；ABI 提供后需新 deploymentId 重扫或另行实现历史解码。当前不会自动发现工厂新建子合约，地址需要显式配置，之后可随协议适配扩展发现机制。

发行、买卖、站台、领取、桥及 IPFS 上传尚未接入真实服务。钱包 SIWE 登录与后端 X OAuth 绑定已接入，X 凭据由用户在 `.env` 配置，详见 [账户接入](AUTH.md)。真实模式中的这些写操作不会调用演示 reducer；没有交易成功回执。未将 AYOO 的发行合约、地址、用户数据或数据库当作 Stands 的业务。

## 本地运行

Node.js 22+，PostgreSQL 16+（数据库名称请独立于 ayoo）。环境模板默认 `live`，网络已配置为 Elysium（99901），RPC 为 `https://rpc.thekleos.xyz/rpc`。

```sh
npm ci
cp .env.example .env.local
cp .env.server.example .env.server.local
cp contracts/deployment.example.json contracts/deployment.json
```

填写自己的链 ID、RPC、部署起始区块、合约地址和数据库连接。`.env.local` 只保存 `VITE_*` 公共配置；服务端读取 `.env.server.local`，不读取 ayoo 的私密 env。`.env*`、本地数据库、测试状态都已加入忽略。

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
| `/api/snapshot?address=0x...` | Stands 业务投影；未配置时 503 `protocolNotConfigured` |
| `/api/launches/:chainId?page=1&limit=20&query=...` | 与 ayoo 类似的列表与 pagination envelope；数据类型为 Stands Token |
| `/api/launches/:chainId/:tokenAddress` | 单个代币 |
| `/api/launches/:chainId/:tokenAddress/events` | 成交记录 |
| `/api/launches/:chainId/:tokenAddress/holders` | 当前 503 `holdersNotConfigured`，待真实持仓投影 |
| `/api/wallets/:chainId/:address/launches` | 钱包创建列表 |
| `/api/wallets/:chainId/:address/fees` | 钱包收入领取记录 |
| `/api/wallets/:chainId/:address/positions` | 钱包持仓 |

业务查询默认返回 503，直到实现真实 Stands 事件投影；这比把 AYOO 事件硬转换成站台分账更准确。路径/envelope 参考 ayoo，Token、成交、费用等业务字段不是 AYOO 的逐字段兼容副本。

收到 ABI 后，在服务端模块导出：

```ts
export async function snapshot({ pool, deployment, address }) {
  // 在同一一致性视图内读取已确认的 stands_events，解析真实发行、交易、分账、领取和账户数据。
  // 返回 src/lib/domain.ts 中的 Store；钱包数据只包含 address 对应的公开链上资产。
  // 不使用 createInitialStore()，不在读取时运行 settle() 改写链上账本。
}
```

设置服务端 `STANDS_PROJECTION_MODULE=/absolute/path/to/adapter.ts`。服务启动时检查模块导出，前端校验完整 Store，不完整数据视为不可用。投影须从规范事件实时读取，或与索引器 rollback 使用同一事务维护，不可只追加缓存而忽略重组。随后还需按真实 ABI 适配报价/模拟调用/签名/链上回执、身份验证，以及详情的真实行情与持仓；当前真实详情保留接入提示。

## 生产部署

新建独立服务目录和数据库。不要直接复制 ayoo 的 `.env.local`、`.deploy.env` 或私钥。

1. 服务端安装 Node.js 22、PostgreSQL、PM2、Nginx、flock，并创建独立 stands 数据库。
2. 将私密服务配置保存到 `/var/www/stands/shared/.env.server.local`，限制文件权限；示例见 `.env.server.example`。
3. 本地配置 `.env.local` 的真实链、RPC、API、可选 WalletConnect ID；填写真实 `contracts/deployment.json`。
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

钱包对齐 ayoo master：使用 `getDefaultConfig`、Installed/Popular 钱包分组及黑色主题；未连接时使用 RainbowKit Connect Modal；已连接时保留项目原钱包面板；切链使用 Chain Modal，不使用 RainbowKit Account Modal。本地 WalletConnect 公开 Project ID 复用 ayoo 的本地配置，仅保存在被忽略的 `.env.local`；部署时请配置自己允许当前站点域名的 Project ID。


真实模式已移除模拟数据预览入口，只读取索引 API；无链上投影时展示空列表或服务状态。创建表单与真实 X 查询保持开放，合约发行操作仍须等待 ABI 接入。
