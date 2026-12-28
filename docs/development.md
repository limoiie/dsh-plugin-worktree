# Development

This guide is for **contributors** working on `dsh-plugin-worktree`.

## Project layout

```text
lib/
  index.js       # host Cordis/Typert service
  worktree.js    # pure git-worktree helpers
  init.js        # optional worktree init-command runner (bash login shell)
  client.js      # browser half (single-file dsh client bundle)
  client.xterm.js  # lazy xterm.js chunk for the worktree terminal panel (generated)
  client.d.ts    # browser/client type declarations
  index.d.ts     # host type declarations
src/xterm-entry.js  # entry bundled into lib/client.xterm.js
scripts/build-xterm.mjs  # esbuild wrapper that emits the loader chunk format
cordis.patch.yml # bundle patch row installed by dsh
docs/            # user + maintainer documentation
tests/           # node:test test suite
```

## Building the xterm chunk

The terminal panel needs xterm.js, which DSH bundles privately inside its own
terminal plugin. The plugin ships its own copy as a lazy, package-local chunk
in the module loader's format. Rebuild it after changing `src/xterm-entry.js`
or bumping `@xterm/xterm` / `@xterm/addon-fit`:

```bash
npm run build:xterm
```

Commit the generated `lib/client.xterm.js`; there is no build step at install
time. `npm test` syntax-checks both files.

## Local linked install

Install the plugin as a linked dependency into the `web` profile:

```bash
cd /absolute/path/to/dsh-plugin-worktree
npm install

dsh plugin --profile web add /absolute/path/to/dsh-plugin-worktree
```

`dsh plugin add` links the profile dependency to this checkout, so edits here
are picked up directly.

> **Important for linked development**: because this checkout is symlinked
> from the profile, Node resolves `@deepseek-ai/dsh-typert-protocol` (and its
> `@deepseek-ai/cordis` peer) from this checkout’s `node_modules`, not from the
> profile. Those packages must be the **same module instances** the dsh host
> uses, otherwise the Typert `Remote` markers are invisible to the dsh API
> gateway and `worktree/create` returns 404. After `npm install`, replace the
> two real installed copies with symlinks to the dsh installation’s copies:
>
> ```bash
> dsh_root="$(dirname "$(dirname "$(command -v dsh)")")"
> rm -rf node_modules/@deepseek-ai/dsh-typert-protocol node_modules/@deepseek-ai/cordis
> ln -s "$dsh_root/@deepseek-ai/dsh-typert-protocol" node_modules/@deepseek-ai/dsh-typert-protocol
> ln -s "$dsh_root/@deepseek-ai/cordis" node_modules/@deepseek-ai/cordis
> ```
>
> On macOS the desktop app keeps its core inside
> `/Applications/DeepSeek Harness.app/Contents/Resources/app.asar`; its CLI is
> `/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh`
> and reports the core version it ships (`0.2.2-rc.5` at the time of writing).
> Run `--version` before trusting that claim: the desktop app auto-updates, and
> the client primitive API moves with it (`0.2.2` removed `Menu.getAnchorRect`
> in favour of CSS anchor positioning). Use that CLI to reproduce the
> environment this plugin targets. The symlinks above only need to point at the
> same core installation the host boots; mixing a `0.1.x` host with this
> checkout’s `0.2.x` dependencies is the usual cause of a 404 on
> `worktree/create`.

## Verify against a dsh 0.2 core

`--dump-config` composes the bundle layers without serving the UI. Point
`DSH_HOME` at a throwaway directory so your real profile is untouched:

```bash
APP_CLI="/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh"
export DSH_HOME="$PWD/.tmp-dsh"
"$APP_CLI" --profile verify --from-default-profile web --dump-config >/dev/null
"$APP_CLI" plugin --profile verify add "$PWD"
"$APP_CLI" --profile verify --dump-config | grep -A1 'dsh-plugin-worktree'
```

The last command should print the composed rows:

```yaml
# == dsh-plugin-worktree
- id: dsh-plugin-worktree
  name: dsh-plugin-worktree
```

Remove `.tmp-dsh` and `.pnpm-store` afterwards; both are already gitignored.

## Iteration loop

After each change:

- host-side changes (`lib/index.js`, `lib/worktree.js`, `lib/init.js`,
  `cordis.patch.yml`) → restart `dsh web`;
- client-side changes (`lib/client.js`) → restart `dsh web` (or trigger the
  client HMR refresh if it is active).

You do **not** need to re-run `dsh plugin add` after every edit. Re-run
`npm install` only when `package.json` dependencies change; re-run
`dsh plugin --profile web install` only when the profile’s dependency graph
needs refreshing.

## Running tests

```bash
npm test
```

The test suite uses Node’s built-in `node:test` runner and exercises the git
helpers against temporary repositories. No external test framework is needed.

## Code style

- Plain ESM JavaScript with JSDoc types.
- The host code is split into a thin service (`lib/index.js`) and pure helpers
  (`lib/worktree.js` for Git, `lib/init.js` for the optional init hook).
- Keep pure functions side-effect free and unit-testable.
- The browser bundle is intentionally self-contained; keep its public surface
  limited to `apply` and `inject`, plus a `__test` export used only by tests.

## Release checklist

See [Release](release.md).
