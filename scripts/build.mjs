import { build } from "esbuild";

const options = { bundle: true, target: "chrome116", outdir: "extension-js" };
await Promise.all([
  build({
    ...options,
    format: "esm",
    entryPoints: {
      background: "src/background/index.ts",
      popup: "src/popup/index.ts",
      "multi-player": "src/multi-player/index.ts",
    },
  }),
  build({
    ...options,
    format: "iife",
    entryPoints: { video: "src/content/index.ts" },
    // Scripting.executeScript returns the script's final expression to the popup.
    footer: { js: "globalThis.unscriptedPipPlayer.inspect();" },
  }),
]);
