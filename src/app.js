const express = require("express");
const config = require("./config");
const routes = require("./routes");

function createApp() {
  const app = express();
  app.disable("x-powered-by");

  app.use((req, res, next) => {
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Access-Control-Allow-Origin", config.corsOrigin);
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE");
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Requested-With");
    if (req.method === "OPTIONS") return res.sendStatus(204);
    next();
  });

  app.use(express.json());
  app.use("/api", routes);

  app.use((req, res) => {
    res.status(404).json({ result: null, error: { code: -32601, message: "Not found" } });
  });
  app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).json({ result: null, error: { code: null, message: "Internal server error" } });
  });

  return app;
}

module.exports = { createApp };
