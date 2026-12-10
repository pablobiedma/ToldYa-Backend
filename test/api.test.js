// API tests against a fake Bitcoin Core RPC server (no bitcoind needed).
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");

let rpcServer, apiServer, api;
const calls = [];

before(async () => {
  rpcServer = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const { method, params } = JSON.parse(body);
      calls.push({ method, params, auth: req.headers.authorization, url: req.url });
      res.setHeader("Content-Type", "application/json");
      if (method === "getblock") {
        res.statusCode = 500;
        return res.end(JSON.stringify({ result: null, error: { code: -5, message: "Block not found" }, id: "toldya" }));
      }
      res.end(JSON.stringify({ result: method === "getblockcount" ? 101 : "ok", error: null, id: "toldya" }));
    });
  });
  await new Promise((r) => rpcServer.listen(0, "127.0.0.1", r));

  Object.assign(process.env, {
    NETWORK: "regtest",
    RPC_URL: `http://127.0.0.1:${rpcServer.address().port}`,
    RPC_USER: "u",
    RPC_PASSWORD: "p",
    RPC_WALLET: "toldya",
  });
  const { createApp } = require("../src/app");
  apiServer = createApp().listen(0, "127.0.0.1");
  await new Promise((r) => apiServer.once("listening", r));
  api = (path) => fetch(`http://127.0.0.1:${apiServer.address().port}/api${path}`);
});

after(() => {
  apiServer.close();
  rpcServer.close();
});

test("health check", async () => {
  const res = await api("/test");
  assert.deepEqual(await res.json(), { msg: "backend works" });
  assert.equal(res.headers.get("access-control-allow-origin"), "http://localhost:3000");
});

test("forwards RPC calls with credentials to the wallet endpoint", async () => {
  const res = await api("/getblockcount");
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { result: 101, error: null, id: "toldya" });
  const call = calls.at(-1);
  assert.equal(call.method, "getblockcount");
  assert.equal(call.auth, "Basic " + Buffer.from("u:p").toString("base64"));
  assert.equal(call.url, "/wallet/toldya");
});

test("passes parameters as JSON values", async () => {
  await api("/getblockhash/7");
  assert.deepEqual(calls.at(-1).params, [7]);
  await api("/getnewaddress");
  assert.deepEqual(calls.at(-1).params, ["toldya", "bech32"]);
});

test("rejects malformed input before calling the node", async () => {
  const before = calls.length;
  for (const path of ['/gettransaction/abc', '/getblock/x"]', "/decoderawtransaction/zz", "/sendtoaddress/addr123456789012/-1"]) {
    const res = await api(path);
    assert.equal(res.status, 400, path);
    assert.equal((await res.json()).result, null);
  }
  assert.equal(calls.length, before);
});

test("returns Bitcoin Core errors instead of hanging", async () => {
  const res = await api("/getblock/" + "0".repeat(64));
  assert.equal(res.status, 500);
  assert.equal((await res.json()).error.message, "Block not found");
});

test("unknown routes give 404", async () => {
  assert.equal((await api("/signrawtransactionwithkey/00")).status, 404);
});
