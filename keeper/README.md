# Stands platform-fees Keeper

Source: Stands-Platform-Fees-Handoff-2026-11-04. Uses the new deployment manifest, metadata LaunchCreated event and BUYBACK_SOURCE_COUNT (five funding sources). The existing RPC pool/throttling remains in place. Use a separate keeper-platform-fees-99901.sqlite database; old Keeper databases remain untouched.

Run `npm run keeper:start`. Server-only `.env`: `KEEPER_PRIVATE_KEY` must match Access.keeper(); `KEEPER_EXECUTE=true` enables execution, otherwise the service plans without signing. `KEEPER_DATABASE_PATH` must point to persistent storage outside release directories. A restart preserves signed transactions, nonces, schedules and safety halts. Never start multiple executors for the same wallet or delete a database to bypass a halt.

The source CLI also supports encrypted V3 keystores through its explicit JSON config. Local and production databases, keystores and passwords are excluded from Git. This launcher uses the environment key requested for this deployment.
