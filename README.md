# dsh-plugin-worktree

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![npm version](https://img.shields.io/npm/v/dsh-plugin-worktree)](https://www.npmjs.com/package/dsh-plugin-worktree)

A [dsh](https://github.com/deepseek-ai/deepseek-harness) plugin that brings
Claude Code-style git worktree support to the dsh web UI.

- **New-session hero** — the workspace chip shows the **root workspace** name when the current session is in a worktree, and the **Worktree** chip shows the current worktree name. You can list the repository’s worktree workspaces, create a new git worktree, or switch to another worktree.
- **Sidebar badge** — worktree workspaces are normal workspaces whose titles carry a `⑂` branch badge.
- **Delete dialog** — deleting a worktree workspace asks whether to also remove the git worktree directory and its `dsh/<name>` branch, or keep them on disk.

## Install

### From npm

```bash
dsh plugin --profile web add dsh-plugin-worktree
```

Restart `dsh web`. The plugin registers the `worktree` bundle row automatically.

### From GitHub

```bash
dsh plugin --profile web add github:limoiie/dsh-plugin-worktree#main
```

Pin a released version by replacing `#main` with a tag, for example:

```bash
dsh plugin --profile web add github:limoiie/dsh-plugin-worktree#v0.1.0
```

Git-hosted installs may need pnpm's `allowBuilds` approval for their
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

For local development, tarball, or manual `cordis.patch.yml` installation, see
[Getting started](docs/getting-started.md).

## Configuration

The `worktree` row accepts:

| field          | default            | meaning                                                       |
| -------------- | ------------------ | ------------------------------------------------------------- |
| `root`         | `process.cwd()`    | directory used for `git rev-parse --show-toplevel`            |
| `worktreesDir` | `.dsh/worktrees`   | worktree root; absolute, or relative to the repository top     |

Name rules: at most 64 characters, one or more `/`-separated segments made of
letters, digits, dots, underscores, and dashes (`feat/okta-sso` works; `.` and
`..` segments are rejected).

## Related plugins

The dsh ecosystem already has several worktree plugins. They are not direct
replacements for each other: they emphasize different parts of the workflow,
so the right choice depends on whether the worktree is primarily for the
**human in the web UI**, for **parallel agent tasks**, or for **durable
agent-created workspaces**.

| Plugin | Focus | Primary interface | Worktree model | Best for |
| --- | --- | --- | --- | --- |
| **dsh-plugin-worktree** (this plugin) | Human-first, web-native worktree sessions | dsh web: new-session hero chip, sidebar `⑂` badges, delete dialog | Regular DSH workspaces created in `.dsh/worktrees/<name>` on a `dsh/<name>` branch | Starting focused sessions in dedicated worktrees and managing them from the dsh web UI, with a clear choice to keep or remove the git worktree and branch on delete |
| [**dsh-plugin-worktrees**](https://github.com/Luck9Star/dsh-worktrees) | Agent-first parallel task isolation | `worktree_*` agent tools | Task-scoped worktrees with a serial merge queue and conflict-scene retention | Dispatching parallel subagents into isolated checkouts and integrating their branches one at a time |
| [**dsh-worktree**](https://github.com/FlashingChen/dsh-worktree) | Durable, Codex-style worktrees | `worktree_*` agent tools and `/worktree` command | Permanent detached checkouts recorded in a per-repo manifest | Having the agent create, list, and reopen long-lived worktrees across sessions without touching the main checkout |

This plugin intentionally keeps the scope on the web UI workflow: a worktree
is just a DSH workspace, so creating one is also creating a session context,
the branch badge makes worktree sessions recognizable in the sidebar, and
deleting asks explicitly whether to remove the worktree directory and its
`dsh/<name>` branch or keep them on disk. It complements agent-tool and
merge-automation plugins rather than competing with them.

## Documentation

- [Getting started](docs/getting-started.md) — install, verify, and configuration for users
- [Development](docs/development.md) — set up a local checkout and iterate
- [Architecture](docs/architecture.md) — how the plugin works
- [Release](docs/release.md) — versioning, publishing, and store registration
- [Contributing](CONTRIBUTING.md) — branch flow and contribution guidelines

## License

[MIT](LICENSE)
