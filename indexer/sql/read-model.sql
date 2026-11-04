ALTER TABLE stands_events ADD COLUMN IF NOT EXISTS block_timestamp bigint;
CREATE TABLE IF NOT EXISTS stands_platform_funding (
 deployment_id text PRIMARY KEY, data jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS stands_token_basics (
 deployment_id text NOT NULL, token_address text NOT NULL, data jsonb NOT NULL,
 PRIMARY KEY(deployment_id,token_address)
);
CREATE TABLE IF NOT EXISTS stands_tokens (
 deployment_id text NOT NULL, launch_id numeric(78,0) NOT NULL, token_address text NOT NULL,
 creator text NOT NULL, target_x_id text NOT NULL, recipient_wallet text,
 created_block numeric(78,0) NOT NULL, data jsonb NOT NULL,
 PRIMARY KEY(deployment_id,token_address), UNIQUE(deployment_id,launch_id)
);
CREATE INDEX IF NOT EXISTS stands_tokens_creator ON stands_tokens(deployment_id,creator);
CREATE INDEX IF NOT EXISTS stands_tokens_target ON stands_tokens(deployment_id,target_x_id);
CREATE TABLE IF NOT EXISTS stands_holders (
 deployment_id text NOT NULL, token_address text NOT NULL, wallet text NOT NULL, amount numeric(78,0) NOT NULL,
 PRIMARY KEY(deployment_id,token_address,wallet),
 FOREIGN KEY(deployment_id,token_address) REFERENCES stands_tokens ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS stands_holders_wallet ON stands_holders(deployment_id,wallet) WHERE amount>0;
CREATE TABLE IF NOT EXISTS stands_swaps (
 deployment_id text NOT NULL, token_address text NOT NULL, transaction_hash text NOT NULL, log_index integer NOT NULL,
 block_number numeric(78,0) NOT NULL, event_timestamp bigint NOT NULL,
 amount0 numeric(78,0) NOT NULL, amount1 numeric(78,0), sqrt_price_x96 text NOT NULL,
 account text, fee numeric(78,0),
 PRIMARY KEY(deployment_id,transaction_hash,log_index),
 FOREIGN KEY(deployment_id,token_address) REFERENCES stands_tokens ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS stands_swaps_token_order ON stands_swaps(deployment_id,token_address,block_number DESC,log_index DESC);
CREATE INDEX IF NOT EXISTS stands_swaps_token_time ON stands_swaps(deployment_id,token_address,event_timestamp DESC);
CREATE TABLE IF NOT EXISTS stands_claims (
 deployment_id text NOT NULL, token_address text NOT NULL, launch_id numeric(78,0) NOT NULL, wallet text NOT NULL,
 transaction_hash text NOT NULL, log_index integer NOT NULL, block_number numeric(78,0) NOT NULL,
 event_timestamp bigint NOT NULL, role text NOT NULL, amount numeric(78,0) NOT NULL,
 PRIMARY KEY(deployment_id,transaction_hash,log_index,role),
 FOREIGN KEY(deployment_id,token_address) REFERENCES stands_tokens ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS stands_claims_wallet ON stands_claims(deployment_id,wallet,block_number DESC,log_index DESC);
CREATE TABLE IF NOT EXISTS stands_read_model_state (
 deployment_id text PRIMARY KEY, block_number numeric(78,0) NOT NULL, block_timestamp bigint NOT NULL,
 version integer NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
