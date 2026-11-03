# Stands.social 前端

React 19 + TypeScript + Vite。支持 PC / H5、中文 / English、亮色 / 暗色。

已参考 ayoo 接入 RainbowKit/wagmi 钱包、集中 API 请求层、PostgreSQL 原始事件索引服务及 PM2/Nginx 部署。配置、API 路径、验证与尚待 ABI 的部分见 [接入说明](docs/INTEGRATION.md)。环境变量模板默认使用 `live`，连接真实钱包与 RPC（Elysium，Chain ID 99901）；先复制 `.env.example` 为 `.env.local`。仅在需要本地演示时改为 `VITE_DATA_MODE=demo`。

## 本地启动

需要 Node.js 22 或更新版本。

```sh
npm ci
npm run dev
```

Vite 会在终端输出本地地址。生产构建与预览：

```sh
npm run build
npm run preview
```

`dist/` 是可部署的静态产物。页面使用路径路由。部署到域名根目录时，服务器需将页面路径回退到 `index.html`（参见 `deploy/nginx.conf`）。公开素材位于 `public/assets/`。

## 页面

- `/` 发现与代币列表
- `/markets` 行情列表（PC 表格 / H5 卡片）
- `/create` 创建代币
- `/token/mira` 代币详情与交易
- `/profile` 个人中心、邀请与收入
- `/bridge` 跨链
- `/platform` 平台币行情、交易结构与回购账本
- `/rules` 完整规则与流程动画

## 前端目录

按 ayoo 的页面组件、公共组件、请求层与 Provider 分层组织；保留 React/Vite 和现有路径路由。

```text
src/
├── app/                 # 应用壳、页面切换和路由解析
├── components/
│   ├── discover/        # 发现页、代币卡片、排序菜单
│   ├── create/          # 创建页、费率选择、图片上传
│   ├── token/           # 代币详情、项目链接、分享海报
│   ├── profile/         # 个人页
│   ├── bridge/          # 跨链页
│   ├── platform/        # 平台页及专属样式
│   ├── rules/           # 规则页、规则内容、教学动画和样式
│   ├── account/         # X 账号绑定弹窗
│   ├── dialogs/         # 跨页面的业务确认弹窗
│   ├── shared/          # 多页面复用的业务组件和价格图表
│   ├── ui/              # 图标、状态、弹窗容器等基础 UI
│   └── kit/             # 独立动画组件库
├── config/              # 前端运行配置
├── hooks/               # 账户、产品状态和国际化 Hook
├── lib/                 # API、授权辅助、业务计算与隔离的演示数据
├── providers/           # 钱包、登录状态和语言 Provider
├── stores/              # 跨页面共享的 Context
├── styles/              # 全局样式和既有样式覆盖，保持加载顺序
├── types/               # 跨组件操作类型
├── main.tsx             # 应用入口
└── vite-env.d.ts
```

页面专属组件放在对应页面目录；被多个页面使用的组件才放入 `shared` 或 `ui`。
业务接口统一通过 `lib/api.ts` 及其专属请求模块访问；钱包与 X 授权的状态逻辑放在 Hook/Provider，避免混入展示组件。

## 行情与费用界面

已合入设计助手的行情页、外部币详情和分享、钱包资产入口、平台回购来源及外部服务费说明。外部服务费按实际费用的 20% / 80% 分配至回购和平台收入；真实执行适配器未配置时保持禁用。详见 [行情接入](docs/MARKETS.md) 和 [外部费用](docs/EXTERNAL-FEES.md)。

行情和外部持仓参考数据仅用于 `demo` 模式；`live` 保留真实钱包、签名登录、X 授权与 API，不展示演示币或演示持仓。

## 同事接入说明

当前包含前端、只读 API 和索引基础设施。真实钱包签名登录及后端 X OAuth 绑定已接入，配置方式见 [账户接入说明](docs/AUTH.md)；X 开发者凭据、Stands ABI、链部署、业务事件投影及桥提供方仍待配置。以下本地状态描述适用于 `demo` 模式。

- `src/providers/ProductProvider.tsx` 管理浏览器本地账户状态，`src/lib/demo-data.ts` 提供展示数据。上线接入时替换这些数据与交易入口，不能将本地状态当作链上凭证。
- `src/lib/domain.ts` 是发行、费用分配、报价与认领规则。新代币保存 `rulesVersion`；历史代币规则不可由前端升级覆盖。
- `src/lib/market.ts` 中 `HYPE_USD` 是静态展示汇率。接入行情时替换为带时间戳的可核对汇率及真实成交、持仓索引。
- `src/components/dialogs/Dialogs.tsx` 的钱包连接、X 关联及交易确认目前驱动本地状态。需要接入真实钱包签名、X 身份验证与链上交易回执。
- `src/components/bridge/Bridge.tsx` 尚无桥提供方、余额及状态查询适配器。页面明确未开放，MAX 和提交禁用，不生成转账回执。接入后按真实资格开放提现领取。
- `src/components/platform/Platform.tsx` 保留完整平台币行情与交易布局。名称、简称、合约及官方池尚未提供，维持未发行、空行情、禁用交易。没有虚构平台币成交或回购回执。
- 跨链仅传递返回上下文；创建草稿和交易输入保存在 `sessionStorage`。返回后仍需重新报价及确认。
- `src/components/token/SharePoster.tsx` 在浏览器生成并下载 **1200 × 630 PNG**。X 分享通过 intent 交给用户编辑并发布，不自动发帖。
- `src/components/rules/content.ts` 为完整中英文规则数据；`src/components/rules/scenes/` 为独立教学动画，不修改业务账本。

## 检查

```sh
npm test
npm run build
```

浏览器工作流检查位于 `checks/`，需安装 Google Chrome，并先在端口 4173 启动生产预览：

```sh
npm run preview -- --port 4173
node checks/frontend-handoff.mjs
node checks/release.mjs
node checks/bridge.mjs
node checks/rules-update.mjs
```

ZIP 包含源码、锁定依赖清单、素材和本次生产构建。不含 `node_modules`、Git 历史、个人账户资料、托管凭据或内部浏览器测试截图。
