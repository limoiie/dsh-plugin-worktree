import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("package.json declares a dsh bundle and client", async () => {
  const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));

  assert.equal(pkg.name, "dsh-plugin-worktree");
  assert.equal(pkg.dsh.bundle.patch, "./cordis.patch.yml");
  assert.equal(pkg.dsh.client.platform, "web");
  assert.deepEqual(pkg.dsh.client.inject, [
    "@deepseek-ai/dsh-client-connection",
    "@deepseek-ai/dsh-client-locale",
    "@deepseek-ai/dsh-client-ui-renderer",
    "@deepseek-ai/dsh-client-ui-workspace",
    "@deepseek-ai/dsh-client-ui-theme",
    "@deepseek-ai/dsh-client-shortcuts",
    "@deepseek-ai/dsh-api-workspace-controller",
    "@deepseek-ai/dsh-api-terminal-controller",
    "@deepseek-ai/dsh-api-gateway",
    "@deepseek-ai/dsh-client-ui-session",
    "@deepseek-ai/dsh-client-ui-dockkit",
  ]);
  assert.equal(pkg.peerDependencies["@deepseek-ai/dsh-typert-protocol"], "^0.3.0-rc.1");
  assert.equal(pkg.peerDependencies["@deepseek-ai/dsh-client-ui-primitives"], "^0.3.0-rc.1");
  assert.equal(pkg.peerDependencies.react, "^19.3.1");
  assert.equal(pkg.engines.dsh, "^0.4.0-rc.1");
  assert.equal(pkg.peerDependencies["@deepseek-ai/cordis"], "^4.2.0");
  assert.ok(pkg.files.includes("lib/index.js"));
  assert.ok(pkg.files.includes("lib/client.js"));
  assert.ok(pkg.files.includes("lib/client.xterm.js"));
  assert.ok(pkg.files.includes("lib/init.js"));
  assert.ok(pkg.files.includes("cordis.patch.yml"));
  assert.ok(pkg.files.includes("LICENSE"));
  assert.equal(pkg.scripts.test, "node --test tests/*.test.js");
  assert.equal(pkg.scripts["build:xterm"], "node scripts/build-xterm.mjs");
});

test("the lazy xterm chunk is built in the loader format", async () => {
  const chunk = await readFile(new URL("../lib/client.xterm.js", import.meta.url), "utf8");

  assert.match(chunk, /window\.__ModuleLoader__\.load\(/);
  assert.match(chunk, /chunk:\s*`client\.xterm\.js`/);
  assert.match(chunk, /return module\.exports;/);
});

test("cordis.patch.yml inserts the worktree row", async () => {
  const patch = await readFile(new URL("../cordis.patch.yml", import.meta.url), "utf8");

  assert.match(patch, /id: dsh-plugin-worktree/);
  assert.match(patch, /name: dsh-plugin-worktree/);
});

test("required repository files exist", async () => {
  const root = new URL("../", import.meta.url);
  const files = [
    "README.md",
    "LICENSE",
    "CHANGELOG.md",
    "CONTRIBUTING.md",
    "docs/getting-started.md",
    "docs/development.md",
    "docs/release.md",
    "docs/architecture.md",
  ];

  for (const file of files) {
    await assert.doesNotReject(readFile(new URL(file, root), "utf8"), `${file} should exist`);
  }
});
