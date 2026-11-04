# Stands platform-fees Keeper

Source: Stands-Universal-V4-Production-Handoff-2026-11-05. Uses the new deployment manifest, metadata LaunchCreated event and BUYBACK_SOURCE_COUNT (five funding sources). The existing RPC pool/throttling remains in place. Use a separate keeper-production-20261105-99901.sqlite database; old Keeper databases remain untouched.

Run `npm run keeper:start`. Server-only `.env`: `KEEPER_PRIVATE_KEY` must match Access.keeper(); `KEEPER_EXECUTE=true` enables execution, otherwise the service plans without signing. `KEEPER_DATABASE_PATH` must point to persistent storage outside release directories. A restart preserves signed transactions, nonces, schedules and safety halts. Never start multiple executors for the same wallet or delete a database to bypass a halt.

The source CLI also supports encrypted V3 keystores through its explicit JSON config. Local and production databases, keystores and passwords are excluded from Git. This launcher uses the environment key requested for this deployment.

Historical catch-up uses shared event-range scanning with sparse boundary/event-block checkpoints (`KEEPER_BLOCK_CHUNK=1000` by default). All indexed logs must match canonical block hashes, and a changing end anchor aborts the batch. Transaction reconciliation, nonce ownership, accounting checks and persisted signed bytes remain unchanged. Run `npm run test:keeper` for the signing and reorg safety regressions.

Reads use the RPC failover pool. Broadcasts use KEEPER_BROADCAST_RPC_URLS (default: deployment rpcUrl / PerpMe). Pending nonce is checked on both clients. Previous deployment databases must not be reused.
