# Stands 事件索引器

实现参考 ayoo `master` 的采集器、processor 和数据库查询分层。使用 Stands 自己的 ABI、事件、部署信息和数据库，不共享 ayoo 的配置或业务表。

## 数据流

`已确认区块 → 原始事件 → processor → 代币 / 持仓 / 成交 / 领取业务表 → 只读 API`

- `engine.ts`：按游标增量扫描核心合约与动态 Token / Vault，校验区块哈希，原子提交事件和进度。
- `processor.ts`：刷新本批事件影响到的发行数据，维护业务表；链重组时从保留的规范事件重建，和原始事件回滚处于同一事务。
- `sql/read-model.sql`：业务表、索引与事件时间戳迁移。
- `server/database-projection.ts`：只读数据库查询层，不创建 RPC 客户端，不在市场 API 请求时读取合约或回放原始事件。

## 表

| 表 | 内容 |
|---|---|
| `stands_events` | 原始日志、ABI 解码参数、区块时间、交易哈希和日志序号 |
| `stands_cursors` / `stands_blocks` | 增量游标和最近 128 个规范检查点 |
| `stands_token_basics` | 代币名称、简称、初始 LP 参数；首次发现时 Multicall 读取并缓存 |
| `stands_tokens` | 发行资料、站台归属、事件累计收入和当前池状态 |
| `stands_holders` | 普通持币地址与精确整数持仓，用于资产目录和持仓统计 |
| `stands_swaps` | 带真实成交地址、手续费、区块时间的成交明细 |
| `stands_claims` | 按钱包和角色记录的真实领取事件 |
| `stands_read_model_state` | 业务表对应的已确认区块及时间 |

交易接口通过 SQL 固定每页 10 条；后续页使用首条记录锚点，保持翻页稳定。K 线接口只读取当前币的价格/成交量序列。窗口统计在数据库内按原始 HYPE 整数聚合；美元价格仍在前端用 BigNumber 和全局 Binance 汇率计算。

## 运行与恢复

```sh
npm run indexer:migrate
npm run indexer:start
```

首次升级时，索引器自动从已有规范日志初始化业务表。缺少的历史区块时间只回填一次，原始事件不重复扫描；静态元数据已缓存则不再读取。

需要手动重建业务表时：

```sh
npm run indexer:rebuild
```

重建使用与索引器相同的数据库互斥锁。保留原始日志、X 绑定和创建者上传资料，仅重建可恢复的派生表。遇到超过检查点范围的链重组，采集器会停止并要求明确重建原始索引。

新批次提交失败时，事件、业务表与游标一起回滚。索引器追平后按 `INDEXER_POLL_INTERVAL_MS` 检查新区块（默认 2 秒），每批最多 `INDEXER_BLOCK_CHUNK` 个区块（默认 100）；当前配置保留 2 个后继区块确认。

## 页面与交易

钱包余额和 `claimable` 由浏览器 Multicall 查询，每 5 秒刷新，交易确认后立即刷新。API 的发行列表、详情、K 线、成交、持仓、领取记录全部读取业务表。站台签名发放和创建者权限校验仍按原有安全流程核验链上状态。

交易成功立即显示回执。索引尚未到达回执区块时，API 返回 `indexerCatchingUp`，前端保留已有数据或显示加载状态，等待索引追上；不再临时回退到 RPC 快照。
