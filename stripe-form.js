/* CM Align — Stripe's form encoding.

   Stripe wants application/x-www-form-urlencoded with bracket nesting, and it
   needs the checkout placeholder left alone. Shared by the Node server and the
   hosted Worker so a request is built one way everywhere. */

function pairs(obj, prefix, out) {
  Object.keys(obj).forEach(function (k) {
    const v = obj[k];
    if (v === undefined || v === null) return;
    const key = prefix ? prefix + "[" + k + "]" : k;
    if (typeof v === "object") pairs(v, key, out);
    else out.push(encodeURIComponent(key) + "=" + encodeURIComponent(String(v)));
  });
  return out;
}

function formBody(obj) {
  return pairs(obj, "", []).join("&")
    // Stripe replaces this placeholder itself, so it has to stay unencoded
    .replace(/%7BCHECKOUT_SESSION_ID%7D/g, "{CHECKOUT_SESSION_ID}");
}

const api = { pairs, formBody };
if (typeof module !== "undefined" && module.exports) module.exports = api;
