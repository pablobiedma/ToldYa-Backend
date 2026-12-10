const config = require("./config");
const { createApp } = require("./app");

createApp().listen(config.port, config.host, () => {
  console.log(`ToldYa backend (${config.network}) running on http://${config.host}:${config.port}`);
  if (!config.fixedAddress) {
    console.warn("FIXED_ADDRESS is not set: /api/sendtofixedaddress will fail until it is.");
  }
});
