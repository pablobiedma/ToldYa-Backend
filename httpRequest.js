// Drop-in replacement for the deprecated `request` package, built on axios.
// Keeps the same call style used in routes/api.js:
//   request({ url, method, headers, body }, (error, response, body) => { ... })
// `response.statusCode` and the raw text `body` are passed to the callback as before.
const axios = require("axios");

module.exports = function request(options, callback) {
  axios({
    url: options.url,
    method: options.method || "GET",
    headers: options.headers,
    data: options.body,
    responseType: "text",
    transformResponse: [(data) => data],
    validateStatus: () => true,
  })
    .then((res) => {
      callback(null, { statusCode: res.status, headers: res.headers }, res.data);
    })
    .catch((err) => {
      callback(err, undefined, undefined);
    });
};
