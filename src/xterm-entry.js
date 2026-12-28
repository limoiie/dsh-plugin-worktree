/**
 * Entry of the lazy xterm chunk (`lib/client.xterm.js`).
 *
 * DSH's own terminal body bundles xterm.js inside its private chunk, which no
 * other plugin can require, so this plugin ships its own copy. The chunk is
 * built by `scripts/build-xterm.mjs` into the module loader's package-local
 * chunk format and loaded from `lib/client.js` through
 * `require.async("./client.xterm.js")`, the same pattern the official terminal
 * plugin uses for its xterm chunk. Nothing here runs at boot.
 */
export { Terminal } from "@xterm/xterm";
export { FitAddon } from "@xterm/addon-fit";
// Bundled as text by the build script and injected once by the panel.
export { default as xtermCss } from "@xterm/xterm/css/xterm.css";
