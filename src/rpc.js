// Minimal JSON-RPC client for Bitcoin Core, using the built-in fetch.
const config = require("./config");

class RpcError extends Error {
  constructor(message, { status = 502, code = null, body = null } = {}) {
    super(message);
    this.name = "RpcError";
    this.status = status;
    this.code = code;
    this.body = body;
  }
}

function endpoint() {
  const { url, wallet } = config.rpc;
  return wallet ? `${url}/wallet/${encodeURIComponent(wallet)}` : url;
}

function authHeader() {
  const { user, password } = config.rpc;
  if (!user && !password) return {};
  return { Authorization: "Basic " + Buffer.from(`${user}:${password}`).toString("base64") };
}

// Sends one request and returns Bitcoin Core's HTTP status and JSON body
// ({ result, error, id }) without interpreting them.
async function raw(method, params = []) {
  let res;
  try {
    res = await fetch(endpoint(), {
      method: "POST",
      headers: { "Content-Type": "text/plain", ...authHeader() },
      body: JSON.stringify({ jsonrpc: "1.0", id: "toldya", method, params }),
      signal: AbortSignal.timeout(config.rpc.timeoutMs),
    });
  } catch (err) {
    throw new RpcError(`Cannot reach Bitcoin Core at ${config.rpc.url}: ${err.message}`);
  }

  const text = await res.text();
  if (res.status === 401 || res.status === 403) {
    throw new RpcError("Bitcoin Core rejected the RPC credentials (check RPC_USER / RPC_PASSWORD)");
  }
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new RpcError(`Unexpected response from Bitcoin Core (HTTP ${res.status})`);
  }
  return { status: res.status, body };
}

// Sends one request and returns just the result, throwing RpcError on any error.
async function call(method, params = []) {
  const { status, body } = await raw(method, params);
  if (body.error) {
    throw new RpcError(body.error.message, {
      status: status >= 400 ? status : 500,
      code: body.error.code,
      body,
    });
  }
  return body.result;
}

module.exports = { raw, call, RpcError };
