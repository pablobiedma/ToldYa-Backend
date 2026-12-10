// Settings come from environment variables, optionally loaded from a local .env file
// (see .env.example). Nothing secret is stored in the repository.
const fs = require("node:fs");
const path = require("node:path");

const envFile = path.join(__dirname, "..", ".env");
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const env = process.env;

const NETWORKS = ["regtest", "testnet", "testnet4", "signet", "mainnet"];
const network = (env.NETWORK || env.network || "regtest").toLowerCase();
if (!NETWORKS.includes(network)) {
  throw new Error(`NETWORK must be one of ${NETWORKS.join(", ")} (got "${network}")`);
}

module.exports = {
  network,
  port: Number(env.PORT) || 4444,
  host: env.HOST || "127.0.0.1",
  corsOrigin: env.CORS_ORIGIN || "http://localhost:3000",

  rpc: {
    url: (env.RPC_URL || "http://127.0.0.1:8332").replace(/\/+$/, ""),
    user: env.RPC_USER || "",
    password: env.RPC_PASSWORD || "",
    wallet: env.RPC_WALLET || "",
    timeoutMs: Number(env.RPC_TIMEOUT_MS) || 30000,
  },

  // Address that receives the funds (minus fee) when a message is published.
  fixedAddress: env.FIXED_ADDRESS || "",
  // Label given to addresses created through /api/getnewaddress. Only those
  // addresses can be spent by /api/sendtofixedaddress.
  addressLabel: env.ADDRESS_LABEL || "toldya",
  addressType: env.ADDRESS_TYPE || "bech32",
  // Optional fixed fee rate in sat/vB; otherwise Bitcoin Core estimates it.
  feeRate: env.FEE_RATE ? Number(env.FEE_RATE) : undefined,
  // OP_RETURN payload limit. 80 bytes is relayed by every Bitcoin Core version.
  maxMessageBytes: Number(env.MAX_MESSAGE_BYTES) || 80,
};
