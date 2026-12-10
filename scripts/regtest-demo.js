// End-to-end demo on regtest (replaces the old init.sh + btc.js).
// Needs bitcoind running in regtest mode and the API server running (npm start).
//   npm run demo -- "your message"
const config = require("../src/config");
const rpc = require("../src/rpc");

const API = process.env.API_URL || `http://127.0.0.1:${config.port}/api`;
const message = process.argv[2] || "Hello from ToldYa";

async function api(path) {
  const res = await fetch(API + path);
  const text = await res.text();
  if (!res.ok) throw new Error(`GET ${path} -> HTTP ${res.status}: ${text}`);
  return res.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text;
}

async function main() {
  if (config.network !== "regtest") throw new Error("The demo only runs with NETWORK=regtest");

  // Mine spendable coins into the node's wallet if it has none yet.
  const balance = await rpc.call("getbalance");
  if (balance < 2) {
    const miner = await rpc.call("getnewaddress", ["miner"]);
    await rpc.call("generatetoaddress", [101, miner]);
  }

  const { result: address } = await api("/getnewaddress");
  console.log("1. New deposit address:", address);

  const { result: fundingTxid } = await api(`/sendtoaddress/${address}/1`);
  await rpc.call("generatetoaddress", [1, await rpc.call("getnewaddress", ["miner"])]);
  console.log("2. Sent 1 BTC to it in transaction", fundingTxid);

  const txid = await api(`/sendtofixedaddress/${fundingTxid}/${encodeURIComponent(message)}`);
  console.log("3. Published message in transaction", txid);

  const { result: hex } = await api(`/getrawtransaction/${txid}`);
  const { result: decoded } = await api(`/decoderawtransaction/${hex}`);
  const opReturn = decoded.vout.find((o) => o.scriptPubKey.type === "nulldata");
  const stored = Buffer.from(opReturn.scriptPubKey.asm.split(" ")[1], "hex").toString("utf8");
  const paid = decoded.vout.find((o) => o.scriptPubKey.address === config.fixedAddress);
  console.log(`4. Message read back from the chain: "${stored}"`);
  console.log(`   ${paid.value} BTC went to the fixed address ${config.fixedAddress}`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
