import {readFileSync} from 'node:fs';
import { metadataSchema } from './token-metadata';
import { xUsersSchema } from './x-users';
import { authSchema } from './auth';
import pg from 'pg';
export function createPool() {
  const connectionString = process.env.INDEXER_DATABASE_URL;
  if (!connectionString) throw new Error('INDEXER_DATABASE_URL is required');
  const pool = new pg.Pool({ connectionString, max: 10, connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000, statement_timeout: 10000, query_timeout: 10000,
    application_name: 'stands' });
  pool.on('error', () => console.error('PostgreSQL connection unavailable'));
  return pool;
}
export const schema = authSchema + xUsersSchema + metadataSchema + `
CREATE TABLE IF NOT EXISTS stands_deployments (
 deployment_id text PRIMARY KEY, chain_id bigint NOT NULL, fingerprint text NOT NULL
);
CREATE TABLE IF NOT EXISTS stands_blocks (
 deployment_id text NOT NULL, block_number numeric(78,0) NOT NULL,
 block_hash text NOT NULL, parent_hash text NOT NULL,
 PRIMARY KEY(deployment_id,block_number)
);
CREATE TABLE IF NOT EXISTS stands_events (
 deployment_id text NOT NULL, chain_id bigint NOT NULL, block_number numeric(78,0) NOT NULL,
 block_hash text NOT NULL, transaction_hash text NOT NULL, log_index integer NOT NULL,
 address text NOT NULL, event_name text, args jsonb, topics jsonb NOT NULL, data text NOT NULL,
 PRIMARY KEY(deployment_id,transaction_hash,log_index)
);
CREATE INDEX IF NOT EXISTS stands_events_order ON stands_events(deployment_id,block_number DESC,log_index DESC);
CREATE INDEX IF NOT EXISTS stands_events_address ON stands_events(deployment_id,address,block_number DESC);
CREATE TABLE IF NOT EXISTS stands_cursors (
 deployment_id text PRIMARY KEY, block_number numeric(78,0) NOT NULL,
 block_hash text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);` + readFileSync(new URL('../indexer/sql/read-model.sql',import.meta.url),'utf8');
