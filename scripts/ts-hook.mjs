// Shared ESM loader hook for regression scripts: lets plain `node` import the lib/*.ts
// sources directly even on Node builds compiled WITHOUT native TypeScript support
// (process.features.typescript === false — e.g. the system /usr/bin/node v22 here).
// resolve: extensionless relative specifiers ("./db") get .ts appended, matching how the
// Next bundler resolves them. load: .ts files are transpiled in-memory with the project's
// own typescript devDependency (module: ESNext, target: esnext — stripping-only semantics
// is what lib/*.ts rely on: no enums, no namespaces, no decorators).
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const ts = require("typescript");

export async function resolve(specifier, context, nextResolve) {
  try {
    return await nextResolve(specifier, context);
  } catch (err) {
    // Extensionless relative specifiers ("./db"): Node ESM never guesses extensions, and on
    // builds without compiled-in TS support even the .ts retry throws ERR_UNKNOWN_FILE_EXTENSION.
    // Claim them ourselves — load() transpiles via the project's own typescript devDependency.
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      !/\.(json|js|mjs|cjs|node)$/.test(specifier) &&
      context.parentURL?.startsWith("file:")
    ) {
      return {
        url: new URL(specifier + ".ts", context.parentURL).href,
        format: "module",
        shortCircuit: true,
      };
    }
    // Absolute .ts URLs (scripts import lib/*.ts directly via pathToFileURL): same claim.
    if (err?.code === "ERR_UNKNOWN_FILE_EXTENSION" && specifier.endsWith(".ts")) {
      return {
        url: specifier.startsWith("file:") ? specifier : pathToFileURL(specifier).href,
        format: "module",
        shortCircuit: true,
      };
    }
    throw err;
  }
}

export async function load(url, context, nextLoad) {
  if (url.endsWith(".ts") && !url.includes("node_modules")) {
    const filePath = url.replace("file://", "");
    const source = readFileSync(filePath, "utf8");
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ESNext,
        inlineSourceMap: false,
      },
      fileName: filePath,
    });
    return { format: "module", source: outputText, shortCircuit: true };
  }
  return nextLoad(url, context);
}
