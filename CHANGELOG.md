# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Worktree terminal panel. A terminal toggle in the session header (last of
  the utilities, beside the right-sidebar toggle; `` Ctrl+Shift+` ``) opens a
  bottom panel listing the terminals of every session in the current checkout
  — a worktree or the main checkout — so a program started from one session
  stays visible from its siblings. Tabs show the owning session, rename in place and close with
  their process; `+` starts a shell in the worktree directory. The panel is
  client-only: it lists terminals through `ctx.webTerminals.watch`, renders
  them with `ctx.webTerminals.view`, and holds every running scoped terminal
  through `remote.terminal.retain`. xterm.js ships in a new lazy chunk,
  `lib/client.xterm.js`, built by `npm run build:xterm`. The panel is a DSH
  docking surface (dockkit): per-pane tab strips, drag-to-edge splits, tab
  moves and divider drags, with chip close ending the terminal. The header
  toggle counts the checkout's running terminals (hidden at zero). The client `inject`
  list gains the terminal controller, gateway, shortcut, theme and session
  packages.
- Panel-local terminal shortcuts: while the terminal panel has focus,
  `` Mod+\ `` splits the focused pane, `` Mod+N `` opens a new terminal,
  `` Mod+W `` closes the active tab, and `Ctrl+H` / `Ctrl+L` move focus to the
  previous / next split. `Mod` is Command on macOS and Control elsewhere.
  DSH's global `Mod+N`, `Mod+W` and `Mod+\` keep their normal meanings outside
  the panel.

### Changed

- The terminal panel shortcut now focuses an already-open panel when focus is
  elsewhere, and closes it only when focus is already inside the panel.

- The macOS Desktop terminal panel shortcut is now `` Ctrl+Shift+` ``,
  replacing `` ⌘+⌥+` ``. macOS reserves `` ⌘+` `` for cycling windows and
  reports `` ⌘+⌥+` `` as a dead key, so neither reaches DSH.

- Terminal panel lifecycle now follows the checkout: opening the panel with no
  terminals creates one in the on-screen Session; closing the last terminal
  closes the panel; creating a split creates a terminal in the new pane; and a
  split pane whose last tab leaves is merged away.

- `engines.dsh` widened from `^0.3.0-rc.1` to `^0.4.0-rc.1` so the plugin loads
  on DeepSeek Harness `0.4.0-rc.1` and newer 0.4.x releases. The previous range
  rejected 0.4.x, so DSH refused the bundle with `incompatible-version`. The
  plugin's used surfaces are unchanged between the two releases: the host
  service still runs through `@deepseek-ai/dsh-typert-protocol` (still
  `0.3.0-rc.1` in the 0.4.0-rc.1 install), and the client still consumes the
  `IWorkspaces` snapshot store, `uiWorkspace.pickDirectory`, and the
  `conversation.hero.workspace` slot, all untouched by the v0.4 workspace
  environment change (`WorkspaceView.path` keeps carrying the main directory).

### Added

- Optional `initCommand` on the `dsh-plugin-worktree` row. When set, the host
  runs it once per newly created worktree after `git worktree add` and before
  `worktree/create` resolves, through a login shell (`bash -lc`) with the new
  checkout as cwd. The command receives `DSH_WORKTREE_PATH`,
  `DSH_WORKTREE_NAME`, `DSH_WORKTREE_BRANCH`, `DSH_REPO_ROOT`, and
  `DSH_SOURCE_ROOT`. A non-zero exit, signal, or 30-minute timeout rejects the
  RPC with the status and bounded stdout/stderr tails while leaving the
  checkout and branch in place. With no `initCommand`, creation is unchanged.

### Fixed

- Closing a terminal tab now removes it from the panel immediately and keeps it
  hidden until the Host roster drops it. Previously the still-current roster
  recreated the disposed terminal view, whose `missingTerminal` fallback
  rendered a full-width "New terminal" button at the bottom of the pane until
  the roster caught up.

- Closing the last terminal in a split no longer flashes an empty pane with a
  new-terminal button before the pane disappears. Tab closes and the dockkit
  settle pass now commit together. A checkout with no terminals keeps the
  dock surface's empty root pane, so its tab strip has the same height and
  the add-terminal control stays at the left end; the empty body shows "No
  terminals in this worktree yet.".

- The worktree terminal panel now scopes Sessions by their live working
  directory (`projectionValues.workingDirectory`) instead of Workspace
  membership or original header `cwd`. Since DSH `0.4` a Session keeps its
  Workspace when `enter_worktree` / `exit_worktree` moves its directory, so
  those Sessions appeared under the old checkout's panel even though `+`
  started the terminal in the new directory (and the reverse after leaving a
  worktree). A directory with no registered Workspace (such as an
  agent-created worktree) is grouped by path, so sibling Sessions in it share
  one panel.
- The terminal panel now groups each terminal by its own launch directory
  (`WebTerminalInfo.cwd`), not by where its owning Session currently works.
  DSH keeps a terminal's process directory when the Session later moves, so a
  shell started in a worktree now stays in that worktree's panel after
  `exit_worktree` (and a main-checkout shell stays with the main checkout
  after `enter_worktree`). The panel keeps watching the Sessions that own such
  terminals and remembers them across page reloads.

- The hero workspace dropdown opened at the bottom-right of the Worktree chip
  instead of below the Workspace chip on dsh `0.2.2-rc.5`. `Menu` dropped
  `getAnchorRect` in 0.2.2 and now positions its portaled list with CSS anchor
  positioning from `anchorRef`; with only the old callback and `anchor: null`
  the list anchored to the empty wrapper span `Menu` renders in place of the
  anchor, which sits right after the Worktree chip. Both hero menus now forward
  `anchorRef` (the Workspace chip's ref for the workspace menu, the plugin's own
  chip ref for the worktree menu) and keep `getAnchorRect` so `0.2.1` cores keep
  their placement. The `0.2.2` anchoring contract is covered by a render-level
  test.

## [0.2.0] - 2026-11-04

### Changed

- Target the dsh `0.2.1-rc.5` core. `@deepseek-ai/dsh-typert-protocol` moves
  from `^0.1.2-rc.1` and `@deepseek-ai/dsh-client-ui-primitives` from
  `^0.1.0-rc.6` to `^0.2.1-rc.5`; `@deepseek-ai/cordis` moves to `^4.0.5`.
- Replace the removed `@deepseek-ai/dsh-client-runtime` client injection with
  the individual 0.2 client modules the plugin consumes:
  `@deepseek-ai/dsh-client-connection`, `@deepseek-ai/dsh-client-locale`,
  `@deepseek-ai/dsh-client-ui-renderer`, `@deepseek-ai/dsh-client-ui-workspace`,
  and `@deepseek-ai/dsh-api-workspace-controller`.
- Resolve the current Session through the 0.2 `mainView` retain marker:
  `SessionListState.current` no longer exists. The old field is still read when
  present, so the plugin keeps working on 0.1 cores.
- Move directory picking from `ctx.workspaces.pickDirectory()` to the 0.2
  `ctx.uiWorkspace.pickDirectory()` capability and inject the `uiWorkspace`
  Cordis service.
- Adapt to the 0.2 primitive surface: `IconFolderCloseRegular` /
  `IconPlusOutlineRegular` icon names, `Modal`’s required `closeLabel`, and the
  modal-owned initial focus (`data-modal-autofocus` instead of `autoFocus`).
- Rename the bundle row id from `worktree` to `dsh-plugin-worktree`. The
  desktop profile bundles `@deepseek-ai/dsh-experimental-tool-worktree`, whose
  patch already inserts `id: worktree`; two rows sharing one id replace each
  other, which silently disabled the agent's `create_worktree` tool. Profile
  config overrides now target `id: dsh-plugin-worktree`.
- Stop rewriting worktree workspace titles. DSH 0.2's workspace tree already
  presents a worktree under its repository, so the `repo ⑂ name` prefix and
  its sidebar icon are removed; worktrees are still recognized by their path.
- Document how the plugin coexists with the built-in
  `@deepseek-ai/dsh-experimental-worktree` / `dsh-experimental-tool-worktree`
  pair (distinct row ids, checkout pools, and lifecycles).
- The hero **Worktree** selector now reflects git's inventory instead of the
  dsh workspace list: it probes the repository with `git worktree list` on
  open, so checkouts created by `git worktree add`, another dsh session, or the
  built-in agent tool appear even when no workspace is registered for them.
  Selecting such a row registers the workspace on demand.
- `worktree/create` now treats `root` as the **source checkout** whose HEAD
  seeds the new branch, while the checkout itself always lands in the root
  project's flat pool. Creating a worktree from another worktree no longer
  nests it under the source checkout and no longer bases the branch on `main`.

### Fixed

- Creating a worktree from a linked worktree could place it in a nested pool
  (`<parent>/.dsh/worktrees/<name>`) or base it on the main checkout instead of
  the source worktree. The host now resolves the main working tree separately
  from the source checkout, keeps every checkout flat, and takes the starting
  commit explicitly from the selected checkout.
- Renaming a worktree workspace no longer empties the sidebar. The sidebar
  patch used to replace `workspace.title` with a React node so the icon could
  render; DSH 0.2's rename dialog calls `displayTitle.trim()` on that value,
  which threw `renameDraft.trim is not a function`, retired the
  `sidebar.workspaces` slot entry, and left the sidebar blank until reload.

### Added

- `worktree/list` RPC (`lib/worktree.js:listGitWorktrees`) returning the main
  checkout and every linked worktree with its branch, managed/external state,
  prunable flag, and display name. The picker ignores prunable entries and
  falls back to registered worktree workspaces if the probe is unavailable.
- Regression tests for the 0.2 wiring: Session resolution from `mainView`,
  hero picker registration options, injected RPC/workspace/directory faces, and
  the decorated workspace snapshot read through the 0.2 list source.
- Tests for the probe: porcelain parsing (detached, locked, prunable, bare),
  managed and external checkouts, listing from inside a linked worktree, custom
  `worktreesDir`, the `worktree/list` service method, and the client-side menu
  model.
- Tests for flat creation: a worktree created from a linked worktree is a
  sibling under the root pool, starts at the source HEAD (not `main`), and an
  external source checkout still uses the root project's pool.

## [0.1.1] - 2026-09-04

### Changed

- Bump `@deepseek-ai/dsh-typert-protocol` dependency range from `^0.1.0-rc.6`
  to `^0.1.2-rc.1` in `peerDependencies` and `devDependencies`, matching the
  dsh `0.1.2-rc.1` runtime. The previous range did not satisfy `0.1.2-rc.1`
  under strict npm semver prerelease rules.
- Refresh `package-lock.json` to resolve the updated ranges.

## [0.1.0] - 2025-08-19

### Added

- Initial release: git worktree sessions for dsh web.
- Project documentation structure: `docs/getting-started.md`,
  `docs/development.md`, `docs/release.md`, `docs/architecture.md`,
  `CONTRIBUTING.md`, and `CHANGELOG.md`.
- Node built-in test suite covering worktree helpers, host service behavior,
  and client-side pure logic.
- `LICENSE` file (MIT).
- Package metadata for npm publishing and community store registration.

### Changed

- Refactored host/worktree code for clarity and maintainability.
- Updated type declarations to include `branchDeleteRefused`.
