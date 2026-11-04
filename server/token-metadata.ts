export const metadataSchema = `CREATE TABLE IF NOT EXISTS stands_token_metadata (
 chain_id bigint NOT NULL, token_address text NOT NULL, creator text NOT NULL,
 description text NOT NULL DEFAULT '', image text, x_url text, telegram_url text, website_url text,
 updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(chain_id,token_address)
);`;
