# dsh-plugin-worktree

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![npm version](https://img.shields.io/npm/v/dsh-plugin-worktree)](https://www.npmjs.com/package/dsh-plugin-worktree)

A [dsh](https://github.com/deepseek-ai/deepseek-harness) plugin that brings
Claude Code-style git worktree support to the dsh web UI. Create, switch, and
delete worktree-backed sessions without leaving the browser.

## Features

- **New-session hero** — the workspace chip shows the **root workspace** name when the current session is in a worktree, and the **Worktree** chip shows the current worktree name. The chip probes the repository with `git worktree list`, so it lists **every** checkout git knows about — including worktrees not yet registered as DSH workspaces — and can create a new git worktree or switch to an existing one.
- **Flat pool** — every worktree is a sibling in the root project's `.dsh/worktrees` pool, even when it was created from another worktree. Only the branch origin is inherited: the new branch starts at the selected checkout's HEAD.
- **Optional initialization hook** — set `initCommand` to run a repository setup command (install dependencies, copy env files, ...) inside each new worktree after git creates it and before the new session opens.
- **Native sidebar display** — worktree workspaces are normal workspaces, so dsh's own sidebar shows them (nested under their repository in the workspace-tree view). The plugin does not rewrite their titles.
- **Delete dialog** — deleting a worktree workspace asks whether to also remove the git worktree directory and its `dsh/<name>` branch, or keep them on disk.
- **Worktree terminal panel** — a terminal panel shared by every session of one worktree. A terminal icon in the session header (just left of the right-sidebar toggle, or `` Ctrl+Shift+` `` on Desktop) opens a bottom panel that lists the terminals of **all** sessions in the current checkout — a worktree or the main checkout — so a dev server started from one session stays visible from its siblings. New terminals start in the worktree directory; tabs show the owning session, can be renamed in place (double-click), and close with their process. See [Worktree terminal panel](#worktree-terminal-panel).

## Requirements

- A working [dsh](https://github.com/deepseek-ai/deepseek-harness) installation
  running a `0.2` core (`0.2.1-rc.5` or `0.2.2-rc.5`)
- A `web` profile (`dsh web`)
- `git` available on the host machine
- Node.js 18 or newer
- `bash` on the host (only needed when `initCommand` is configured)

## Install

### From npm

```bash
dsh plugin --profile web add dsh-plugin-worktree
```

Restart `dsh web`. The plugin registers the `dsh-plugin-worktree` bundle row
automatically (the id is namespaced so it can coexist with the desktop
profile's `worktree` row from `@deepseek-ai/dsh-experimental-worktree`).

### From GitHub

```bash
dsh plugin --profile web add github:limoiie/dsh-plugin-worktree#main
```

Pin a released version by replacing `#main` with a tag, for example:

```bash
dsh plugin --profile web add github:limoiie/dsh-plugin-worktree#v0.2.0
```

Git-hosted installs may need pnpm's `allowBuilds` approval for the package's
`prepare` script, as pnpm prints during installation.

### Update

```bash
dsh plugin --profile web update dsh-plugin-worktree
```

Restart `dsh web` after updating.

If you installed from GitHub, re-run the same GitHub install command to move to
the latest commit of that branch or tag.

### Remove

```bash
dsh plugin --profile web remove dsh-plugin-worktree
```

Restart `dsh web` after removing. This uninstalls the plugin and removes its
bundle layer from the `web` profile.

## Quick start

1. Install the plugin and restart `dsh web`.
2. Open a new session.
3. In the workspace picker, open the **Worktree** chip.
4. Choose **New worktree…**, enter a name such as `feat/okta-sso`, and confirm.
5. dsh creates a git worktree at `<rootProject>/.dsh/worktrees/<name>` on a `dsh/<name>` branch starting at the current checkout's HEAD — a flat sibling of every other worktree — and opens a new session inside it.

To switch later, start another new session and pick a checkout from the
**Worktree** chip. The chip shows the repository's main checkout plus every git
worktree, whether it was created here, with `git worktree add`, or by another
dsh session; picking one without a workspace registers it first. To remove a
worktree workspace, use the sidebar delete flow and choose whether to also
remove the git worktree and its branch.

## Configuration

The `dsh-plugin-worktree` row accepts:

| field          | default            | meaning                                                       |
| -------------- | ------------------ | ------------------------------------------------------------- |
| `root`         | `process.cwd()`    | directory used to locate the git repository            |
| `worktreesDir` | `.dsh/worktrees`   | worktree root; absolute, or relative to the repository top     |
| `initCommand`  | unset              | optional shell command run once in each newly created worktree before `worktree/create` returns |

Name rules: at most 64 characters, one or more `/`-separated segments made of
letters, digits, dots, underscores, and dashes (`feat/okta-sso` works; `.` and
`..` segments are rejected).

Users can override these values in their profile or home `cordis.patch.yml` by
targeting `id: dsh-plugin-worktree` without editing the plugin.

### Initialization hook

When `initCommand` is configured, the host runs it synchronously after
`git worktree add` succeeds and before `worktree/create` resolves. The command
runs through a login shell (`bash -lc <command>`) with the new checkout as its
working directory, so the toolchain PATH from your interactive shell (`mise`,
`direnv`, `just`, `uv`, `pnpm`, ...) is available. The browser does not open a
session in the worktree until the command finishes.

The command is invoked exactly once per newly created worktree and receives:

| variable | value |
| --- | --- |
| `DSH_WORKTREE_PATH` | absolute path of the new checkout (also its cwd) |
| `DSH_WORKTREE_NAME` | normalized worktree name from the dialog |
| `DSH_WORKTREE_BRANCH` | final branch name (`dsh/<name>` unless overridden) |
| `DSH_REPO_ROOT` | main working tree of the repository |
| `DSH_SOURCE_ROOT` | selected checkout whose `HEAD` seeded the branch (equals `DSH_REPO_ROOT` when creating from the main checkout) |

The host environment is inherited.

If the command exits non-zero, is terminated by a signal, or exceeds its
30-minute timeout, `worktree/create` rejects with an error that includes the
exit status and the tail of stdout and stderr (8 KiB per stream), and the client
does not open a session in the worktree. The new checkout and branch are
deliberately left in place for inspection or manual cleanup.

Example for a repository that keeps a Zed-style init script in its main
checkout:

```yaml
- id: dsh-plugin-worktree
  name: dsh-plugin-worktree
  config:
    initCommand: |
      if [ -f "$DSH_REPO_ROOT/scripts/worktree_init.sh" ]; then
        bash "$DSH_REPO_ROOT/scripts/worktree_init.sh" "$DSH_WORKTREE_PATH" "$DSH_REPO_ROOT"
      fi
```

The guard makes the profile-wide command a no-op in repositories without that
script. Running the main checkout's script (rather than the one committed on
the new branch) matches Zed's `create_worktree` task hook.

The hook requires `bash` and is POSIX-only. `initCommand` is profile-wide, so
use the repository guard above when only some repositories need setup.

## How it works

- The host service exposes `worktree/create`, `worktree/list`, `worktree/remove`, `worktree/removeWorktree`, and `worktree/branchExists` RPCs.
- `worktree/list` runs `git worktree list --porcelain`, so the hero picker reflects git's real inventory rather than only registered workspaces.
- Creating a worktree always puts the new checkout in the root project's flat pool, `<mainRepo>/.dsh/worktrees/<name>` — even when you start from an existing worktree. Only the branch origin is inherited: `git worktree add -b <branch> <path> <source HEAD>` seeds it from the selected checkout's HEAD, so worktrees never nest under one another.
- If `initCommand` is configured, the host runs it once inside the new checkout and waits for it to finish; a failure rejects `worktree/create` with the status and output tail. The checkout and branch stay on disk.
- The browser client registers the picked worktree path as a normal DSH workspace (idempotently, so an already-registered checkout is reused) and opens a new session inside it.
- Deleting a worktree workspace asks whether to remove the git worktree and/or its branch before removing the workspace registration.

The initialization hook only covers checkouts created by this plugin's
`worktree/create` flow. Built-in agent worktrees (`.agents/worktrees/`) and
checkouts created directly with `git worktree add` are not initialized.

See [Architecture](docs/architecture.md) for implementation details.

## Worktree terminal panel

DSH's right sidebar is per session: a terminal opened in one session is
invisible from its siblings. When you run a program per worktree — a dev
server, a watcher — that means browsing every session to find and restart it.
The terminal panel fixes that by grouping terminals by **checkout** (worktree
or main) instead.

- **Scope** — each terminal belongs to the checkout it was launched in: DSH
  records the terminal's initial working directory, and entering or leaving a
  worktree later does not change it. The panel shows the checkout the on-screen
  Session currently works in (its live working directory), and lists the
  terminals whose own launch directory is that checkout — so a shell started
  in a worktree stays in that worktree's panel even after its owning Session
  runs `exit_worktree`, and terminals started in the main checkout do not
  follow it into a worktree. A Session that entered a worktree and one created
  in it share the same panel once both work there. Switching to a Session in
  another checkout shows that checkout's terminals.
- **Toggle** — a terminal icon in the session header, last among the
  utilities, right beside the right-sidebar toggle. The Desktop shortcut is
  `` Ctrl+Shift+` `` on macOS, Windows and Linux.
  When the panel is open but focus is elsewhere, the shortcut moves focus into
  the panel; it closes the panel only when focus is already inside it.
  The panel's open state and height persist across reloads.
- **Panel keys** — while focus is inside the terminal panel, `` Mod+\ `` splits
  the focused pane, `` Mod+N `` opens a new terminal, `` Mod+W `` closes the
  active tab, and `Ctrl+H` / `Ctrl+L` move focus to the previous / next split
  (left / right in a horizontal layout). `Mod` is Command on macOS and Control
  elsewhere. These overrides are panel-local: outside the panel DSH's own
  `Mod+N`, `Mod+W` and `Mod+\` shortcuts keep their normal meanings.
- **Tabs** — one tab per terminal, labelled with its owning session and name.
  Double-click a tab to rename it; `×` or `Delete` closes the terminal and ends
  its process, exactly as closing the sidebar tab does. The tab leaves
  immediately and stays hidden while the Host roster catches up. Exited shells
  stay with their exit code until closed.
- **Lifecycle** — opening the panel on a checkout with no terminals creates
  one in the on-screen Session once the checkout's terminal rosters are known.
  Closing the panel's last terminal closes the panel; reopening it creates a
  new terminal. While a checkout has no tabs (including while rosters load),
  the dock surface keeps its empty root pane with the same-height tab strip
  and the add-terminal control at its left end, and the body shows
  “No terminals in this worktree yet.”.
- **New terminal** — `+` starts a shell in the checkout the on-screen Session
  currently works in — the same live working directory DSH uses for its own
  terminal creation — owned by that session, and the new terminal is scoped
  to that checkout from then on; the chevron picks another installed shell.
- **Docking** — the panel is a DSH docking surface (the same kit as the
  right sidebar): each pane has its own tab strip, a tab drags to a pane's
  edge to split (or onto another pane to move), dividers drag, and a chip's
  close control closes the terminal. The strip's `+` opens a terminal in that
  pane; the surface-wide controls at the far end are new-with-shell and close.
  Creating a split also starts a terminal in the new pane, and a split pane
  whose last tab leaves is merged away.
  The toggle in the session header counts the checkout's running terminals
  and shows no count at zero.
- **Shared processes** — terminals stay owned by their session on the host, so
  the sidebar's own terminal tabs of that session show the same processes,
  and agent terminals (if the terminal bundle is on) appear with their Agent
  badge and hand-back action.
- **Holds** — while the panel is open, every running terminal of the scope is
  held for this window, so DSH's two-hour idle reclamation does not reclaim it.

The panel is a browser-side addition: it lists terminals through DSH's
terminal controller (`webTerminals.watch`) and renders them with the same
model the sidebar uses (`webTerminals.view`). Processes live as long as the
DSH host; they do not survive a host restart or the disposal of their session.

## Safety

- Worktree names are validated to prevent path traversal and invalid git names.
- Worktree paths are resolved under the configured worktrees directory; paths that escape it are rejected.
- Branch deletion uses `git branch -d`, so git refuses to delete branches with unmerged commits; the client surfaces that as “branch kept”.
- The configured worktrees directory is added to `.git/info/exclude` on a best-effort basis so main-checkout status stays clean.

## Related plugins

The dsh ecosystem already has several worktree plugins. They are not direct
replacements for each other: they emphasize different parts of the workflow,
so the right choice depends on whether the worktree is primarily for the
**human in the web UI**, for **parallel agent tasks**, or for **durable
agent-created workspaces**.

| Plugin | Focus | Primary interface | Worktree model | Best for |
| --- | --- | --- | --- | --- |
| **dsh-plugin-worktree** (this plugin) | Human-first, web-native worktree sessions | dsh web: new-session hero chip, Worktree picker, delete dialog | Regular DSH workspaces created in `.dsh/worktrees/<name>` on a `dsh/<name>` branch | Starting focused sessions in dedicated worktrees and managing them from the dsh web UI, with a clear choice to keep or remove the git worktree and branch on delete |
| [**dsh-plugin-worktrees**](https://github.com/Luck9Star/dsh-worktrees) | Agent-first parallel task isolation | `worktree_*` agent tools | Task-scoped worktrees with a serial merge queue and conflict-scene retention | Dispatching parallel subagents into isolated checkouts and integrating their branches one at a time |
| [**dsh-worktree**](https://github.com/FlashingChen/dsh-worktree) | Durable, Codex-style worktrees | `worktree_*` agent tools and `/worktree` command | Permanent detached checkouts recorded in a per-repo manifest | Having the agent create, list, and reopen long-lived worktrees across sessions without touching the main checkout |

This plugin intentionally keeps the scope on the web UI workflow: a worktree
is just a DSH workspace, so creating one is also creating a session context,
dsh's workspace tree already presents it under its repository, and deleting
asks explicitly whether to remove the worktree directory and its `dsh/<name>`
branch or keep them on disk. It complements agent-tool and merge-automation
plugins rather than competing with them.

### Built-in DSH worktree support

The desktop profile bundles `@deepseek-ai/dsh-experimental-worktree` and
`@deepseek-ai/dsh-experimental-tool-worktree`: an agent `create_worktree` tool
that creates checkouts under `.agents/worktrees/` and moves the current
session's working directory into them. It is **agent-scoped**, not a workspace
manager.

This plugin covers the human side and coexists with it:

- the bundle row id is namespaced (`dsh-plugin-worktree`) so it does not shadow
  the built-in `worktree` row;
- this plugin's **creation and removal** flows only touch `.dsh/worktrees/`
  checkouts on `dsh/<name>` branches; the built-in agent tool keeps creating
  and reclaiming its own `.agents/worktrees/` checkouts;
- the Worktree chip still *lists* agent-created checkouts, because they are
  ordinary git worktrees. Selecting one registers a DSH workspace for it and
  opens a session there; it does not move, rewrite, or delete the agent's
  checkout;
- the plugin adds no title decoration, so the sidebar keeps dsh's native
  worktree presentation (including the workspace-tree nesting);
- the delete dialog only offers git-worktree removal for `.dsh/worktrees/`
  workspaces; agent-created checkouts keep their existing lifecycle.

## Documentation

- [Getting started](docs/getting-started.md) — install, verify, and configure
- [Architecture](docs/architecture.md) — how the plugin works
- [Development](docs/development.md) — set up a local checkout and iterate
- [Release](docs/release.md) — versioning, publishing, and store registration
- [Contributing](CONTRIBUTING.md) — branch flow and contribution guidelines

## Development

```bash
npm install
npm test
```

The terminal panel ships its own copy of xterm.js in the lazy chunk
`lib/client.xterm.js` (DSH bundles its copy privately). Rebuild it after
changing `src/xterm-entry.js`:

```bash
npm run build:xterm
```

See [Development](docs/development.md) for the full local setup.

## License

[MIT](LICENSE)
