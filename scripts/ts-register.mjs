// Preload entry for spawned child processes: registers the shared TS transpilation hook
// (scripts/ts-hook.mjs) before the main module is resolved, so `node --import scripts/ts-register.mjs <lib/*.ts>`
// works on Node builds without compiled-in TypeScript support (process.features.typescript === false).
import { register } from "node:module";

register("./ts-hook.mjs", import.meta.url);
