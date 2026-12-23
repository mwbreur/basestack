import { AsyncLocalStorage } from "node:async_hooks";
import { isIP } from "node:net";

// Next bundles the application separately from server.mjs. Share only the
// request context, never a process-wide "last IP" or a caller-controlled header.
const key = Symbol.for("basestack.clientAddress");
const context = (globalThis[key] ??= new AsyncLocalStorage());
export const currentAddress = () => context.getStore();

export function normalize(value) {
  if (typeof value !== "string" || value.includes("%")) return null;
  if (isIP(value) === 4) return value;
  if (isIP(value) !== 6) return null;
  const ip = new URL("http://[" + value + "]/").hostname.slice(1, -1);
  const mapped = /^::ffff:([a-f0-9]+):([a-f0-9]+)$/.exec(ip);
  if (!mapped) return ip;
  return mapped
    .slice(1)
    .flatMap((hex) => {
      const n = parseInt(hex, 16);
      return [n >> 8, n & 255];
    })
    .join(".");
}

export function clientAddress(peer, real, trusted) {
  const remote = normalize(peer);
  if (!remote) return null;
  return remote === trusted ? (normalize(real) ?? remote) : remote;
}

export function withClient(req, trusted, handle) {
  const ip = clientAddress(
    req.socket.remoteAddress,
    req.headers["x-real-ip"],
    trusted,
  );
  // Downstream libraries should see only the validated address.
  delete req.headers["cf-connecting-ip"];
  delete req.headers.forwarded;
  delete req.headers["x-forwarded-for"];
  delete req.headers["x-real-ip"];
  if (ip) {
    req.headers["x-real-ip"] = ip;
    req.headers["x-forwarded-for"] = ip;
  }
  return context.run(ip, handle);
}
