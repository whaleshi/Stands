const path = require("node:path");

const app = path.resolve(__dirname, "..");
const shared = process.env.ECHOTILL_SHARED_DIR || "/var/www/echotill/shared";
const interpreter = process.env.ECHOTILL_NODE_BINARY || process.execPath;
const origin = "http://127.0.0.1:4181";

module.exports = {
  apps: [
    {
      name: "echotill-web",
      cwd: app,
      interpreter,
      script: path.join(app, "node_modules/next/dist/bin/next"),
      args: ["start", "--hostname", "127.0.0.1", "--port", "4181"],
      env: {
        NODE_ENV: "production",
        ECHOTILL_INDEX_FILE: path.join(shared, "index/market.json"),
        ECHOTILL_TRUST_PROXY: "1",
      },
    },
    {
      name: "echotill-indexer",
      cwd: app,
      interpreter,
      script: path.join(app, "scripts/indexer.mjs"),
      env: { ECHOTILL_INDEX_ORIGIN: origin },
    },
    {
      name: "echotill-keeper",
      cwd: app,
      interpreter,
      script: path.join(app, "scripts/rewards-keeper.mjs"),
      node_args: [`--env-file=${path.join(shared, "keeper.env")}`],
      env: {
        ECHOTILL_KEEPER_WALLET: "0x1B5BaF1ae88276E24A1BeaF5C235655F95868211",
        ECHOTILL_KEEPER_INCOME_WALLET: "0x504A6727e783123CB9795c79B7F0eB9f55DbF4DD",
        ECHOTILL_KEEPER_STATE_DIR: path.join(shared, "keeper"),
      },
      restart_delay: 5000,
    },
  ],
};
