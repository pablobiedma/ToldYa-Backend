// HTTP API. Route paths and response shapes match the original ToldYa backend,
// so the frontend keeps working: most routes return Bitcoin Core's JSON-RPC
// response ({ result, error, id }) as-is.
const express = require("express");
const config = require("./config");
const rpc = require("./rpc");

const router = express.Router();

class BadRequest extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const isHash = (s) => /^[0-9a-fA-F]{64}$/.test(s);
const isHex = (s) => s.length % 2 === 0 && /^[0-9a-fA-F]+$/.test(s);
const isAddress = (s) => /^[a-zA-Z0-9]{14,90}$/.test(s);

function param(req, name, check, what) {
  const value = req.params[name];
  if (!check(value)) throw new BadRequest(`Invalid ${name}: expected ${what}`);
  return value;
}

const hashParam = (req, name) => param(req, name, isHash, "a 64-character hex hash");
const hexParam = (req, name) => param(req, name, isHex, "a hex string");
const addressParam = (req, name) => param(req, name, isAddress, "a Bitcoin address");

function heightParam(req, name) {
  const n = Number(param(req, name, (s) => /^\d+$/.test(s), "a block height"));
  return n;
}

// Wraps an async handler so errors reach the error middleware.
const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

// Defines a GET route that forwards one RPC call and returns Bitcoin Core's JSON.
function forward(path, method, paramsFor = () => []) {
  router.get(
    path,
    handle(async (req, res) => {
      const { status, body } = await rpc.raw(method, paramsFor(req));
      res.status(status === 200 ? 200 : status).json(body);
    })
  );
}

router.get("/test", (req, res) => res.json({ msg: "backend works" }));

// Node information
forward("/getblockcount", "getblockcount");
forward("/getbestblockhash", "getbestblockhash");
forward("/getconnectioncount", "getconnectioncount");
forward("/getdifficulty", "getdifficulty");
forward("/getblockchaininfo", "getblockchaininfo");
forward("/getmininginfo", "getmininginfo");
forward("/getpeerinfo", "getpeerinfo");
forward("/getrawmempool", "getrawmempool");
forward("/estimatesmartfee", "estimatesmartfee", () => [6]);

// Blocks and transactions
forward("/getblock/:hash", "getblock", (req) => [hashParam(req, "hash")]);
forward("/getblockhash/:index", "getblockhash", (req) => [heightParam(req, "index")]);
forward("/getrawtransaction/:id", "getrawtransaction", (req) => [hashParam(req, "id")]);
forward("/decoderawtransaction/:hex", "decoderawtransaction", (req) => [hexParam(req, "hex")]);
forward("/sendrawtransaction/:hex", "sendrawtransaction", (req) => [hexParam(req, "hex")]);

// Wallet
forward("/getaddressinfo/:address", "getaddressinfo", (req) => [addressParam(req, "address")]);
forward("/getreceivedbyaddress/:address", "getreceivedbyaddress", (req) => [
  addressParam(req, "address"),
  0,
]);
forward("/gettransaction/:txid", "gettransaction", (req) => [hashParam(req, "txid")]);
forward("/getnewaddress", "getnewaddress", () => [config.addressLabel, config.addressType]);

// Pays from the node's wallet. For testing only, so it is disabled on mainnet.
router.get(
  "/sendtoaddress/:address/:amount",
  handle(async (req, res) => {
    if (config.network === "mainnet") {
      throw new BadRequest("sendtoaddress is disabled on mainnet", 403);
    }
    const address = addressParam(req, "address");
    const amount = Number(req.params.amount);
    if (!(amount > 0)) throw new BadRequest("Invalid amount: expected a positive number of BTC");
    const { status, body } = await rpc.raw("sendtoaddress", [address, amount]);
    res.status(status === 200 ? 200 : status).json(body);
  })
);

// Publishes a message: spends the coins received in :txid (sent to an address
// created by /getnewaddress) to FIXED_ADDRESS, with :msg in an OP_RETURN output.
// The node's wallet signs, so no private key ever leaves Bitcoin Core.
// Responds with the new transaction id as plain text, as before.
router.get(
  "/sendtofixedaddress/:txid/:msg",
  handle(async (req, res) => {
    const txid = hashParam(req, "txid");
    const message = Buffer.from(req.params.msg, "utf8");
    if (message.length === 0 || message.length > config.maxMessageBytes) {
      throw new BadRequest(`Message must be 1-${config.maxMessageBytes} bytes`);
    }
    if (!config.fixedAddress) {
      throw new BadRequest("FIXED_ADDRESS is not set on the server", 500);
    }

    const tx = await rpc.call("gettransaction", [txid]);
    const received = (tx.details || []).filter((d) => d.category === "receive");
    let payment = null;
    for (const detail of received) {
      const info = await rpc.call("getaddressinfo", [detail.address]);
      if ((info.labels || []).includes(config.addressLabel)) {
        payment = detail;
        break;
      }
    }
    if (!payment) {
      throw new BadRequest("This transaction did not pay an address created by /api/getnewaddress", 404);
    }

    const unspent = await rpc.call("gettxout", [txid, payment.vout, true]);
    if (!unspent) throw new BadRequest("These coins have already been spent", 409);

    const created = await rpc.call("createrawtransaction", [
      [{ txid, vout: payment.vout }],
      [{ data: message.toString("hex") }, { [config.fixedAddress]: unspent.value }],
    ]);

    const fundOptions = { add_inputs: false, subtractFeeFromOutputs: [1] };
    if (config.feeRate) fundOptions.fee_rate = config.feeRate;
    const funded = await rpc.call("fundrawtransaction", [created, fundOptions]);

    const signed = await rpc.call("signrawtransactionwithwallet", [funded.hex]);
    if (!signed.complete) throw new BadRequest("The wallet could not sign this transaction", 500);

    const sentTxid = await rpc.call("sendrawtransaction", [signed.hex]);
    res.type("text/plain").send(sentTxid);
  })
);

// Errors: always JSON in the same { result, error } shape as Bitcoin Core.
router.use((err, req, res, next) => {
  if (err instanceof BadRequest) {
    return res.status(err.status).json({ result: null, error: { code: -8, message: err.message } });
  }
  if (err instanceof rpc.RpcError) {
    if (err.body) return res.status(err.status).json(err.body);
    console.error(err.message);
    return res.status(err.status).json({ result: null, error: { code: null, message: err.message } });
  }
  next(err);
});

module.exports = router;
