# dsh-plugin-worktree

A dsh plugin that brings ChatGPT-style git worktree support to the dsh web UI.

- **New-session hero** — the workspace selector lists **root workspaces only**;
  the workspace chip shows the root workspace name even when the current
  session is in a worktree. The **Worktree** chip (right after it) shows the
  current worktree name and lists the selected repository’s worktrees,
  including **Main**. The Worktree chip can create a new git worktree through
  its **New worktree…** action. Selecting a different worktree switches the
  session to that worktree workspace and archives the old blank “New Session”
  item so the sidebar shows it under the target worktree folder.
- **Sidebar badge** — a worktree workspace is a normal workspace whose title
  carries a `⑂` branch badge after the name. The sidebar **Add workspace**
  button keeps its original folder-picking behavior.
- **Delete dialog** — deleting a worktree workspace always deletes the dsh
  workspace record. Two optional checkboxes let you also remove the git
  worktree directory and, if that is checked, its `dsh/<name>` branch. The
  dialog closes only after the workspace is deleted, then a toast reports the
  result.

Worktree creation flow:

1. the user types a worktree name (e.g. `feat/okta-sso`);
2. the branch input shows `dsh/feat/okta-sso` as its default placeholder; the
   user may overwrite it with a custom branch name;
3. if the target branch already exists, the dialog warns the user and disables
   creation;
4. after confirmation the plugin runs
   `git worktree add -b <branch> <repo>/.dsh/worktrees/<name> HEAD`;
5. the new session is created and opened with its cwd inside that worktree.

After the session is created its cwd is immutable (dsh stores the session cwd
in the session header and the workspace registry validates session attachment
against it), so all following turns run locally inside the worktree.

## Install

Install host-side dependencies into the plugin checkout, then add the plugin
to the `web` profile. `dsh plugin` forwards to pnpm and automatically appends
the package to `dsh.profile.bundles` when it detects the package declares a
`dsh.bundle` patch (this one does):

```bash
cd /absolute/path/to/dsh-plugin-worktree
npm install

dsh plugin --profile web add /absolute/path/to/dsh-plugin-worktree
```

Restart `dsh web`. That is all — no manual `cordis.patch.yml` edit is needed.
You can verify the result in `~/.dsh/profiles/web/package.json`; it should
show the dependency (as a `link:` spec) and
`"dsh-plugin-worktree"` appended to `dsh.profile.bundles`.

### Development install

During development, `dsh plugin add` links the profile dependency to this
checkout (`link:/absolute/path/to/dsh-plugin-worktree`), so edits here are
picked up directly.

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

After each change:

- host-side changes (`lib/index.js`, `lib/worktree.js`, `cordis.patch.yml`) →
  restart `dsh web`;
- client-side changes (`lib/client.js`) → restart `dsh web` (or trigger the
  client HMR refresh if it is active).

You do **not** need to re-run `dsh plugin add` after every edit. Re-run
`npm install` only when `package.json` dependencies change; re-run
`dsh plugin --profile web install` only when the profile's dependency graph
needs refreshing.

### Stable/deployment install

For a non-linked install, pack the plugin and install the tarball:

```bash
cd /absolute/path/to/dsh-plugin-worktree
npm pack

dsh plugin --profile web add /absolute/path/to/dsh-plugin-worktree/dsh-plugin-worktree-0.1.0.tgz
```

pnpm installs the tarball as a regular dependency (not a live link), so later
local edits do not affect the installed copy.

### Manual row install (alternative)

If you prefer not to add the bundle, first run `npm install` in this checkout
and install the dependency into the profile, then add an entry to
`~/.dsh/profiles/web/cordis.patch.yml`:

```yaml
- insert:
    - id: worktree
      name: dsh-plugin-worktree
      config:
        root: !!js process.cwd()
        worktreesDir: .dsh/worktrees
```

## Configuration

The `worktree` row accepts:

| field          | default            | meaning                                                       |
| -------------- | ------------------ | ------------------------------------------------------------- |
| `root`         | `process.cwd()`    | directory used for `git rev-parse --show-toplevel`            |
| `worktreesDir` | `.dsh/worktrees`   | worktree root; absolute, or relative to the repository top     |

Name rules: at most 64 characters, one or more `/`-separated segments made of
letters, digits, dots, underscores, and dashes (`feat/okta-sso` works; `.` and
`..` segments are rejected).

## How it works

- **Host side** — `lib/index.js` mounts `ctx.worktree`, a
  `TypertRemoteService` with four remote methods:
  - `worktree/create` runs `git rev-parse --show-toplevel`, then
    `git worktree add -b <branch> <worktreesDir>/<name> HEAD`, where `<branch>`
    defaults to `dsh/<name>` unless a custom branch is supplied, and returns
    `{ path, branch, repoRoot }`.
  - `worktree/branchExists` checks whether a branch already exists.
  - `worktree/remove` runs `git worktree remove --force <path>`, then safely
    deletes the branch with `git branch -d dsh/<name>`; if the branch has
    unmerged commits, git refuses and the branch is kept. Returns
    `{ removed, branch, branchDeleted, branchDeleteRefused }`.
  - `worktree/removeWorktree` runs `git worktree remove --force <path>` but
    keeps the branch, and returns
    `{ removed, branch, branchDeleted: false, branchDeleteRefused: false }`.
- **Client side** — `lib/client.js`:
  - shadows `conversation.hero.workspace` at priority `-1` and re-creates the
    workspace picker with an inline **Worktree** chip and worktree menu;
  - renders the worktree creation modal directly from that chip (the sidebar
    and hero directory-flow slots are left untouched, so **Add workspace**
    keeps its original folder picker);
  - decorates the workspace snapshot store so worktree workspaces carry
    `worktree: true` and a `⑂` badge in their display title;
  - patches the sidebar `WorkspaceBrowser` delete request so worktree
    workspaces show the worktree/branch removal dialog **before** dsh's own
    confirm modal (non-worktree deletes keep the original confirmation).

## Icon attribution

The worktree icon used in the hero Worktree chip and worktree menu is the
original [Microsoft vscode-codicons](https://github.com/microsoft/vscode-codicons)
worktree icon, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
