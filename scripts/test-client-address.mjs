import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import {
  clientAddress,
  currentAddress,
  normalize,
  withClient,
} from "../lib/client-address.mjs";

const proxy = "192.0.2.2";
const visitor = "198.51.100.10";
assert.equal(clientAddress(proxy, visitor, undefined), proxy);
assert.equal(clientAddress(visitor, "203.0.113.8", proxy), visitor);
assert.equal(clientAddress("::ffff:192.0.2.2", visitor, proxy), visitor);
assert.equal(normalize("2001:0db8:0:0:0:0:0:1"), "2001:db8::1");
for (const invalid of [
  "unknown",
  "127.1",
  "1.2.3.4, 192.0.2.2",
  "fe80::1%eth0",
  undefined,
]) {
  assert.equal(clientAddress(proxy, invalid, proxy), proxy);
}
await Promise.all(
  [visitor, "203.0.113.8"].map(async (ip, i) => {
    const req = {
      socket: { remoteAddress: ip },
      headers: {
        "x-real-ip": proxy,
        "cf-connecting-ip": proxy,
        "x-forwarded-for": proxy,
        forwarded: "for=" + proxy,
      },
    };
    await withClient(req, proxy, async () => {
      await delay(10 - i);
      assert.equal(currentAddress(), ip);
      assert.deepEqual(req.headers, { "x-real-ip": ip, "x-forwarded-for": ip });
    });
  }),
);
assert.equal(currentAddress(), undefined);
console.log(
  "PASS direct peers, trusted proxy, invalid headers, normalized IPs and request isolation",
);
