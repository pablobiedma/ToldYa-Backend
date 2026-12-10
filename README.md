# ToldYa backend

API for ToldYa: it writes a short message into the Bitcoin blockchain (in an `OP_RETURN` output) by spending coins that a user sent to a deposit address, and forwards the coins to a fixed address.

It talks to your own Bitcoin Core node over RPC. Bitcoin Core's wallet creates the deposit addresses and signs the transactions, so this server never sees or stores a private key.

## Requirements

- Node.js 20.12 or newer
- [Bitcoin Core](https://bitcoincore.org/en/download/) (any recent version; tested against the 32.x RPC interface)

## Setup

1. Install the dependencies:

   ```
   npm install
   ```

2. Configure Bitcoin Core: copy `bitcoin.conf.example` to your Bitcoin data directory as `bitcoin.conf` and set your own RPC password.

3. Start the node and create a wallet for ToldYa, e.g. on regtest:

   ```
   bitcoind -regtest -daemon
   bitcoin-cli -regtest createwallet toldya
   bitcoin-cli -regtest -rpcwallet=toldya getnewaddress fixed
   ```

   The last command prints an address you can use as `FIXED_ADDRESS`.

4. Copy `.env.example` to `.env` and fill it in (RPC credentials, wallet name, `FIXED_ADDRESS`). `.env` is ignored by git.

5. Start the API:

   ```
   npm start        # or: npm run dev  (restarts on file changes)
   ```

   It listens on `http://127.0.0.1:4444` by default.

## Try it on regtest

With `bitcoind -regtest` and the API running:

```
npm run demo -- "your message"
```

This mines some test coins, creates a deposit address, funds it, publishes the message to `FIXED_ADDRESS` and reads it back from the chain.

## How publishing works

1. The frontend calls `GET /api/getnewaddress` and shows the address to the user.
2. The user sends coins to it.
3. The frontend calls `GET /api/sendtofixedaddress/:txid/:msg` with the funding transaction id and the message (up to 80 bytes).
4. The server spends exactly that payment: one `OP_RETURN` output with the message, and the rest (minus the network fee) to `FIXED_ADDRESS`. It responds with the new transaction id as plain text.

Only payments to addresses created by `/api/getnewaddress` (labelled `toldya` in the wallet) can be spent this way, and each payment only once.

## API

All routes are `GET` under `/api`. Unless noted, they return Bitcoin Core's JSON-RPC response, `{ "result": ..., "error": ..., "id": ... }`. Errors use the same shape with a 4xx/5xx status.

| Route | Bitcoin Core call |
| --- | --- |
| `/test` | health check, returns `{ "msg": "backend works" }` |
| `/getblockcount`, `/getbestblockhash`, `/getconnectioncount`, `/getdifficulty`, `/getblockchaininfo`, `/getmininginfo`, `/getpeerinfo`, `/getrawmempool` | same name |
| `/estimatesmartfee` | `estimatesmartfee 6` |
| `/getblock/:hash`, `/getblockhash/:height` | same name |
| `/getrawtransaction/:txid`, `/decoderawtransaction/:hex`, `/sendrawtransaction/:hex` | same name |
| `/getaddressinfo/:address`, `/getreceivedbyaddress/:address`, `/gettransaction/:txid` | same name (wallet) |
| `/getnewaddress` | new deposit address, labelled `toldya` |
| `/sendtoaddress/:address/:amount` | pays from the node's wallet; for testing, disabled on mainnet |
| `/sendtofixedaddress/:txid/:msg` | publishes a message (see above); returns the txid as text |

`/signrawtransactionwithkey` from the first version was removed: it took a private key in the URL. Signing now happens inside the Bitcoin Core wallet.

## Tests

```
npm test
```

Runs the API against a fake RPC server; no Bitcoin node needed.

## Security notes

- The API has no authentication and controls a wallet. Keep it on `127.0.0.1` (the default) or behind an authenticated proxy, especially on mainnet.
- Use a strong RPC password (or `rpcauth`) and never commit `.env` or `bitcoin.conf`.
