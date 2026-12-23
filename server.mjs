import http from "node:http";
import { parseArgs } from "node:util";
import next from "next";
import { normalize, withClient } from "./lib/client-address.mjs";

const { values } = parseArgs({
  options: {
    port: { type: "string", short: "p" },
    hostname: { type: "string", short: "H" },
  },
});
const port = Number(values.port ?? process.env.PORT ?? 3000);
const hostname =
  values.hostname ?? process.env.BASESTACK_BIND_HOST ?? "0.0.0.0";
const app = next({ dev: false, hostname, port });
await app.prepare();
const proxy = process.env.BASESTACK_TRUSTED_PROXY;
const trusted = normalize(proxy);
if (proxy && !trusted)
  throw Error("BASESTACK_TRUSTED_PROXY must be a single IP address");
const handle = app.getRequestHandler();
const server = http.createServer((req, res) => {
  withClient(req, trusted, () => handle(req, res)).catch((error) => {
    console.error("Request failed", error);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
});
server.listen(port, hostname, () =>
  console.log("BaseStack listening on", hostname, port),
);
