# 钱包登录与 X 绑定

采用 RainbowKit 连接外部钱包、SIWE 签名登录和后端 X OAuth 绑定，不使用 Privy，也不预生成收款钱包。连接后继续使用项目原钱包面板。

## 本地配置

当前开发服务：前端 `http://localhost:5173`，API `http://127.0.0.1:4181`。使用独立的本地 `stands_social` PostgreSQL 数据库，不连接 ayoo 数据库。页面已清除预览代币与行情，身份来自真实登录服务。

本地忽略文件 `.env` 中已预留：

```dotenv
AUTH_APP_ORIGIN=http://localhost:5173
AUTH_CHAIN_ID=99901
AUTH_RPC_URL=https://rpc.thekleos.xyz/rpc
X_CLIENT_ID=
X_CLIENT_SECRET=
```

在 X 开发者后台开启 OAuth 2.0，设置与以下内容完全一致的回调地址，再将凭据填入 `.env`：

```text
http://localhost:5173/api/auth/x/callback
```

生产环境更换为自己的 HTTPS 域名及对应回调。`AUTH_APP_ORIGIN` 不带末尾斜杠。SDK/后端不会读取前端传来的用户名作为身份。OAuth 仅申请 `tweet.read users.read`，用于读取已授权用户身份，不申请发帖权限；不保留 X access token 或 refresh token。

前后端统一使用 `.env`。服务端优先保留进程环境变量，再从 `.env` 补充；不再读取 `.env.server.local`。修改后重启 `npm run api:dev`；Vite 的 `API_PROXY_TARGET` 指向本地 API 端口。服务端密钥不要使用 `VITE_` 前缀。

```sh
npm run indexer:migrate
npm run api:dev
npm run dev
```

API 的钱包登录与 X 绑定可在没有合约部署文件时独立运行；索引器仍需要真实部署配置。生产 PM2 使用同一个 API。已有部署脚本仍要求真实合约部署文件，未执行远程部署。

## 用户流程

1. 连接钱包：RainbowKit；不自动请求签名。
2. 点击原钱包面板的“签名登录”，或在“我的 → 关联 X 账号”中签名登录。
3. 后端生成含域名、URI、chain ID、随机 nonce 和到期时间的 SIWE 消息。
4. 后端验证签名并原子消费 nonce，设置 HttpOnly、SameSite=Lax 会话 cookie；HTTPS 环境同时设置 Secure。
5. 已登录用户发起“授权并绑定 X”，使用 Authorization Code + S256 PKCE、一次性 state。授权绑定到发起时的钱包登录会话。
6. 后端使用授权码换 token，从 X `/2/users/me` 获取不可变 X ID，再保存与当前验签钱包的绑定。
7. 点击绑定会同步打开授权小窗，完成签名后在该窗口访问 X。OAuth 回调通知原页面重新读取会话，更新已验证的 X 昵称和头像，并尝试关闭授权窗口；每个代币仍需独立确认站台。

钱包签名登录不产生链上交易、不支付 Gas。会话持续 7 天，绑定/解绑要求最近 15 分钟内签名；超时可在原钱包面板重新签名。拒绝签名、切换钱包、请求失败不会产生已登录状态。页面恢复时会核对 cookie 会话和当前钱包地址，不将某个钱包的 X 身份展示给另一个钱包。

## API

所有接口沿用 `{success,data}` / `{success:false,error:{code}}`。POST 需要匹配的 Origin 和 JSON；已登录写操作额外要求会话对应的 `X-CSRF-Token`。

| 接口 | 用途 |
|---|---|
| `POST /api/auth/nonce` | 获取服务端生成的 SIWE 消息，输入钱包地址 |
| `POST /api/auth/verify` | 提交消息和签名，建立钱包会话 |
| `GET /api/auth/session` | 当前钱包会话、CSRF token 与已验证 X 身份 |
| `POST /api/auth/logout` | 撤销当前会话并清除 cookie |
| `POST /api/auth/x/start` | 发起 X 绑定，返回官方授权 URL |
| `GET /api/auth/x/callback` | 验证授权并绑定，浏览器重定向入口 |
| `POST /api/auth/x/unlink` | 解除关联并保留绑定审计记录 |

钱包只能绑定一个 X ID，一个 X ID 只能绑定一个钱包。重复验证同一绑定会刷新账号显示名；绑定其他钱包或替换 X 身份会被拒绝，不会静默覆盖。主动解除关联后可通过完整签名/OAuth 流程重新绑定。历史链上转账、分账记录和领取记录不因解绑而改写。

数据库使用 `stands_auth_nonces`、`stands_auth_sessions`、`stands_x_oauth_states`、`stands_x_bindings`、`stands_x_binding_events`、`stands_auth_rate_limits`。会话凭据仅存哈希；过期 nonce/session/state 会清理。state 一次性、绑定会话与地址，并在授权网络请求完成后重新检查会话有效性；解绑会取消待处理绑定并更新版本，防止旧回调重新绑定。绑定使用数据库唯一约束和事务锁。

服务端 nonce 接口有按来源地址的共享分钟限流及单钱包待处理挑战数量限制。默认读取实际 TCP 来源；经本机 Nginx 代理时来源会聚合，正式部署需结合反向代理限流和请求量调整，当前未信任用户可伪造的转发 IP 请求头。

## 领取边界

钱包签名登录和 X OAuth 绑定已接到站台凭证接口。服务端读取链上目标 X ID，并签发绑定 launchId、X ID、钱包、nonce、deadline、signerEpoch 及链/合约域的 EIP-712 凭证；合约首次确认后永久锁定钱包。后续领取只由该钱包调用合约，不需要再次 OAuth。签名密钥默认空，配置方法和当前边界见 [合约接入](CONTRACTS.md)。数据库绑定本身不是链上提款凭证。

模拟数据只用于界面预览，不伪造真实钱包资产或成功的链上回执。

## 验证

```sh
npm test
npm run test:integration
npm run typecheck:server
npm run build
node checks/wallet-auth.mjs
```

集成测试在临时 PostgreSQL 中执行真实 EOA 签名校验、nonce 重放/过期、会话、Origin/CSRF、OAuth state 与 PKCE、绑定唯一性、解绑审计和回调取消。X 网络响应为可控测试响应，不是实际 X OAuth 验证。浏览器测试使用随机测试钱包签名并访问本地真实 API，覆盖登录、刷新恢复、X 配置缺失、切换账户和注销，不使用用户钱包或真实资金。

实现依据：[SIWE](https://eips.ethereum.org/EIPS/eip-4361)、[X OAuth 2.0](https://docs.x.com/fundamentals/authentication/oauth-2-0/authorization-code)。

## Public X account lookup

Create's endorser input waits 600 ms after typing. `GET /api/x/users?username=boz`
accepts a username with an optional leading `@` (1–15 letters, digits or underscores).
The API first reads `stands_x_users` in PostgreSQL, case-insensitively. On a miss,
it calls X's official `GET /2/users/by/username/{username}?user.fields=profile_image_url`
and saves the X ID, username, display name, avatar URL and fetch timestamp before returning.
Existing database entries work without X API credentials. Missing credentials never return fixture identities in live mode.

Configure `X_BEARER_TOKEN` in the ignored server `.env`, then restart the API.
This app-only token is separate from `X_CLIENT_ID` / `X_CLIENT_SECRET`, which support
OAuth ownership verification. Never put the bearer token in a `VITE_` variable.
Run `npm run indexer:migrate` before deploying this change. No contract deployment is needed for lookup.

Identical in-flight lookups share one request per API process. Upstream calls have an
8-second timeout and a process-wide limit of 30 calls/minute. Failed lookups are not stored.
Multiple API replicas need a shared gateway quota if a deployment-wide budget is required.
Avatar URLs are restricted to HTTPS `pbs.twimg.com`, with the existing logo fallback on image failure.

Per the database-first requirement, saved entries do not automatically expire. Names,
photos and handles may become stale; a future refresh job should fetch updates by X ID,
including clearing outdated handle mappings. Lookup is display/selection only: it does
not verify ownership or authorize fees. OAuth still verifies the claimant's immutable
X ID, and a future real launch endpoint must revalidate the target on the server.

Official reference: https://docs.x.com/x-api/users/get-user-by-username

If the API cannot reach X directly, configure server-only `HTTPS_PROXY` (and optionally
`HTTP_PROXY`) in `.env`, plus `NO_PROXY=localhost,127.0.0.1,::1` to keep local API calls
direct. The server uses Undici's environment proxy agent; it does not automatically
inherit macOS proxy settings. Restart the API after changing environment variables.
Errors distinguish network failures, invalid credentials (401), forbidden access
(403), insufficient credits (402), and rate limits (429), without returning secrets.

## X authorization popup

The frontend opens a 560×720 popup directly in the click handler, before awaiting
wallet signatures or API calls. A blocked popup shows a retry instruction without
navigating the original page. The start request stores `popup: true` with the
session-bound OAuth state. The callback returns a minimal CSP-protected completion
page and sends only its result and correlation state, never OAuth credentials.
The original page validates the window origin/source and OAuth state; a same-origin
BroadcastChannel supports completion when the opener reference is severed. It then
reloads the authenticated session, checking that the wallet is still the same.
Account changes, logout and unmount cancel the active flow. Closing authorization
returns a cancellation after focus returns to the original page; waiting is bounded
to ten minutes. The registered callback URL does not change.

On mobile, window appearance is controlled by the browser and may be a new tab or
full-screen page instead of a floating window. Automatic closing is best-effort;
the completion page also tells the user they can close it manually.

Validation: `node checks/x-popup.mjs` uses controlled authorization responses (no real
user grant), covering the original URL, wrong-state rejection, opener-independent
completion and popup blocking. PostgreSQL integration tests cover popup callbacks.
