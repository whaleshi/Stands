# Stands V2 Keeper

Source: Stands-V2-Deployed-Handoff-2026-11-04. Only V2 deployment addresses and the V2 LaunchCreated event are used.

Run `npm run keeper:start`. Server-only `.env`: `KEEPER_PRIVATE_KEY` must match Access.keeper(); `KEEPER_EXECUTE=true` enables execution, otherwise the service plans without signing. `KEEPER_DATABASE_PATH` must point to persistent storage outside release directories. A restart preserves signed transactions, nonces, schedules and safety halts. Never start multiple executors for the same wallet or delete a database to bypass a halt.

The source CLI also supports encrypted V3 keystores through its explicit JSON config. Local and production databases, keystores and passwords are excluded from Git. This launcher uses the environment key requested for this deployment.
