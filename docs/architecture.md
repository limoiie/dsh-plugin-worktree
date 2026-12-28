# Architecture

`dsh-plugin-worktree` is a dsh **bundle** with both a host half and a browser
half.

## Bundle manifest

`package.json` declares:

```json
{
  "dsh": {
    "bundle": { "patch": "./cordis.patch.yml" },
    "client": {
      "inject": [
        "@deepseek-ai/dsh-client-connection",
        "@deepseek-ai/dsh-client-locale",
        "@deepseek-ai/dsh-client-ui-renderer",
        "@deepseek-ai/dsh-client-ui-workspace",
        "@deepseek-ai/dsh-api-workspace-controller"
      ],
      "platform": "web"
    }
  }
}
```

`cordis.patch.yml` inserts one loader row:

```yaml
- insert:
    - id: dsh-plugin-worktree
      name: dsh-plugin-worktree
```

When a profile lists this package in `dsh.profile.bundles`, dsh applies that
patch and loads the `worktree` service.

## Host side

`lib/index.js` mounts `ctx.worktree`, a `TypertRemoteService` with five remote
methods:

- `worktree/create` — validate the name, resolve the **source** checkout (the
  selected main checkout or worktree) and the **main** working tree, create a
  flat worktree at `<mainRepo>/.dsh/worktrees/<name>` whose `dsh/<name>` branch
  starts at the source HEAD, optionally run the configured `initCommand`
  inside it, and return `{ path, branch, repoRoot }`.
- `worktree/list` — run `git worktree list --porcelain` and return the
  repository root plus every worktree it knows about.
- `worktree/remove` — remove a worktree **and** its branch before the workspace
  registration is deleted.
- `worktree/removeWorktree` — remove a worktree only, keeping its branch.
- `worktree/branchExists` — check whether a branch already exists.

The service delegates Git mechanics to `lib/worktree.js` and the optional
initialization hook to `lib/init.js`. Both contain no dsh imports, so they can
be tested against real repositories and processes.

### Worktree discovery

The hero’s **Worktree** chip is a git selector, not a workspace selector. When
the displayed workspace’s root project changes and whenever its menu opens, the
browser calls `worktree/list`; the host runs:

```text
git worktree list --porcelain
```

and returns one row per checkout:

```json
{
  "repoRoot": "/repo",
  "worktrees": [
    { "path": "/repo", "branch": "main", "main": true, "managed": false, "prunable": false, "name": "main" },
    { "path": "/repo/.dsh/worktrees/feat/x", "branch": "dsh/feat/x", "main": false, "managed": true, "prunable": false, "name": "feat/x" }
  ]
}
```

`repoRoot` is the **first** porcelain entry (the main working tree), not the
output of `git rev-parse --show-toplevel`: invoked from inside a linked
worktree, `rev-parse` returns the linked checkout, while a relative
`worktreesDir` must resolve against the repository that owns the worktrees.
`managed` marks paths under this plugin’s configured worktrees directory;
`name` is the managed-relative path, otherwise the branch (or the directory
basename for a detached checkout). Prunable entries are returned with
`prunable: true` and filtered by the picker.

This probe makes the menu independent of workspace registration. A checkout
created by `git worktree add`, by another dsh session, or by the built-in agent
worktree tool appears even when no Workspace points at it. Selecting such a row
calls `workspaces.create({ path })` first — the controller resolves an existing
workspace idempotently — and then selects the returned workspace. Already
registered checkouts reuse their workspace id directly.

If the probe cannot run (first paint, a directory outside a git repository, or
an `worktree/list` failure), the picker falls back to the registered workspaces
under this plugin’s worktrees directory so it still works on hosts that cannot
answer the RPC. A probe failure with no fallback rows renders a disabled
“Could not read git worktrees” row instead of an empty menu.

### Worktree creation flow

1. The user types a worktree name (e.g. `feat/okta-sso`).
2. The client calls `worktree/create` with `root` set to the **selected**
   checkout (the main working tree or a linked worktree).
3. The host resolves two roots: `git rev-parse --show-toplevel` for the source
   checkout (whose HEAD seeds the branch) and `git worktree list --porcelain`
   for the **main** working tree (which owns the pool). It then reads the
   source HEAD and runs
   `git worktree add -b dsh/<name> <mainRepo>/.dsh/worktrees/<name> <source HEAD>`.
4. If the row configures `initCommand`, the host runs it synchronously in the
   new checkout and waits for it to finish (see below). A failed command
   rejects `worktree/create`; the checkout and branch remain on disk, and the
   client shows the RPC error instead of opening a session.
5. Only after initialization succeeds does the host return the path. The client
   creates a new dsh session whose cwd is inside that worktree.

After the session is created its cwd is immutable (dsh stores the session cwd
in the session header and the workspace registry validates session attachment
against it), so all following turns run locally inside the worktree.

### Worktree initialization hook

`WorktreeService` accepts one optional config value, `initCommand`. With no
command configured, creation behaves exactly as before and no shell is spawned.
When configured, the service resolves the selected checkout's top-level with
`resolveRepoRoot()` and calls `runWorktreeInit()` from `lib/init.js` after
`createGitWorktree()` succeeds:

- **Shell and cwd** — the command runs through a login shell
  (`bash -lc <command>`) with the new worktree as its cwd, so the user's
  interactive toolchain (`mise`, `direnv`, `just`, `uv`, `pnpm`, ...) is on
  `PATH`. The hook is POSIX-only.
- **Context** — the runner inherits the host environment and adds
  `DSH_WORKTREE_PATH` (the new checkout, also the cwd), `DSH_WORKTREE_NAME`
  (the normalized name), `DSH_WORKTREE_BRANCH` (the final branch),
  `DSH_REPO_ROOT` (the main working tree) and `DSH_SOURCE_ROOT` (the selected
  checkout whose `HEAD` seeded the branch; equal to `DSH_REPO_ROOT` when
  creating from the main checkout). Contract variables override inherited ones.
- **Lifetime** — the command has its own 30-minute timeout, independent of
  `runGit()`'s 30-second Git timeout. On timeout the runner signals the child's
  process group (SIGTERM, then SIGKILL after a grace period) so grandchildren
  from the login shell stop too.
- **Output and failure** — stdout and stderr are captured to bounded tails
  (8 KiB per stream). A non-zero exit, terminating signal, timeout, or spawn
  failure rejects with a `WorktreeInitError` whose message contains the status
  and both tails; `exitCode`, `signal`, `timedOut`, `stdout`, and `stderr` are
  available as fields. The runner does not remove the checkout or branch, so
  the user can inspect the failed setup or clean it up manually.

The init command is profile-wide. The documented profile override guards on
the main checkout's script so it is a no-op for repositories without one. It is
not a repository-local convention: `.dsh/worktree-init` discovery is not
implemented.

### Flat worktree pool

The worktree pool belongs to the root project, not to whichever checkout the
creation started from. A worktree created from another worktree is therefore a
**sibling** under `<mainRepo>/.dsh/worktrees/<name>`; it is not nested inside
its source checkout (for example, not
`<mainRepo>/.dsh/worktrees/parent/.dsh/worktrees/child`). The only parentage
the child inherits is the branch's starting commit: `<source HEAD>` above is
the selected checkout's HEAD, so a child can branch from unmerged **commits**
in its source worktree while remaining a peer in every listing, workspace tree,
and cleanup path. Uncommitted changes stay in the source checkout, since git
cannot copy a dirty index into a new worktree.

This matters for `worktree/list` as well: because all checkouts share the same
git common directory, `git worktree list --porcelain` reports the main working
tree and every linked checkout as one flat set. The selector does not nest or
regroup them by which checkout created which.

### Worktree deletion flow

1. The client detects a worktree workspace in the sidebar delete request.
2. It shows a confirmation dialog with two checkboxes: delete the git worktree,
   and delete the branch.
3. If requested, it calls `worktree/remove` or `worktree/removeWorktree`.
4. It deletes the dsh workspace registration.
5. It shows a toast summarizing whether the branch was deleted or kept because
   it had unmerged commits.

## Client side

`lib/client.js` is a self-contained dsh client bundle. It:

- shadows `conversation.hero.workspace` at priority `-1` and re-creates the
  workspace picker with an inline **Worktree** chip and worktree menu;
- probes `worktree/list` for the repository of the displayed workspace, then
  renders git’s inventory in the worktree menu (main checkout first), adopting
  a workspace on demand when a probed checkout has no registration;
- renders the worktree creation modal directly from that chip (the sidebar and
  hero directory-flow slots are left untouched, so **Add workspace** keeps its
  original folder picker);
- decorates the workspace snapshot store so worktree workspaces carry
  `worktree: true`, `worktreeName`, `rootPath`, `rootWorkspaceId`, and
  `rootWorkspaceTitle` (the display title is left untouched);
- patches the sidebar `WorkspaceBrowser` delete request so worktree workspaces
  show the worktree/branch removal dialog **before** dsh’s own confirm modal
  (non-worktree deletes keep the original confirmation).

### Why titles are not rewritten

dsh 0.2's workspace browser reads `workspace.title` as a plain string: the
rename dialog calls `displayTitle.trim()`, duplicate detection compares titles,
and the workspace tree derives nesting from paths, not labels. An earlier
version replaced the title with `root ⑂ name` and, for the sidebar, with a
React node. That crashed `WorkspaceBrowser` on rename
(`renameDraft.trim is not a function`), the `sidebar.workspaces` slot entry
abdicated, and the sidebar stayed empty until reload. Titles therefore stay
native; the sidebar still recognizes worktrees by their path, while the hero
selector uses the git probe described above.

### Worktree terminal panel

DSH's right sidebar owns one docking surface per session and its terminal
controller owns every terminal per session, so a terminal is only visible from
the session that opened it. The panel groups terminals by worktree instead,
without touching the host:

- **Scope key** — `worktreeKeyOf(sessionId)` follows the Session's live
  working directory: DSH `0.4` projects it as
  `projectionValues.workingDirectory`, and its terminal controller launches
  user shells there. The directory is matched to a Workspace by path — a
  worktree Workspace (the ones this plugin registers, see
  `decorateWorkspaceSnapshot`) is named after the worktree, a main checkout
  after its workspace — and an unmatched directory becomes a path-keyed scope.
  Workspace membership is deliberately not authoritative: since DSH `0.4` a
  Session keeps its Workspace when `enter_worktree` / `exit_worktree` (or
  another Host move) changes its directory, so membership and original
  header cwd would leave the panel on the wrong checkout. Cores without the
  projection keep the former membership, recorded-`sessionWorktree`, and
  header-cwd fallback order.
- **Rosters** — `createTerminalPanelController` calls
  `ctx.webTerminals.watch(sessionId)` for the Sessions that can own a terminal
  of the shown checkout (one shared Host stream per Session per window):
  Sessions working there now, every member of the Workspace at that checkout
  (a member that moved away still owns terminals started there), and Sessions
  remembered in `localStorage` as having owned a terminal of that checkout after
  a page reload. It flattens the rosters into the tab list (`rosterEntries`)
  and keeps only entries whose terminal's own `WebTerminalInfo.cwd` matches
  the shown checkout. That `cwd` is the terminal's launch directory and is
  independent of the owning Session's current directory, so a terminal stays
  in the worktree it started in after its Session enters or leaves a checkout.
  Terminals the panel created keep their view key so the model instance
  survives the roster's arrival.
- **Rendering** — each tab is rendered by `ctx.webTerminals.view(...)`, the
  same React-free `TerminalView` the sidebar uses; the xterm screen is a port
  of the official sidebar body (`terminal.tsx` and its theme/cursor/IME
  helpers) that loads xterm from the package-local chunk
  `lib/client.xterm.js`, built by `scripts/build-xterm.mjs` because DSH
  bundles its own copy privately.
- **Docking** — the panel embeds `DockController`/`DockSurface` from
  `@deepseek-ai/dsh-client-ui-dockkit`, the right sidebar's own kit. The roster
  mirrors into the tab tree (`syncLayout`: a listed terminal gets a tab, a
  tab without its terminal goes), the planner's settle pass merges a pane its
  last tab left, and a chip close closes the terminal through the roster path.
  Closing tabs and the settle pass run in one dockkit commit, so a pane emptied
  by the close never renders its empty-pane strip and add button before it
  merges. The settle pass merges every split pane whose last tab left; there
  is no pending empty pane, because creating a split also creates a terminal
  in the new pane. Closing the checkout's last terminal closes the panel, and
  opening the panel while each watched Session's first roster frame has
  arrived empty creates one in the on-screen Session. While a checkout has no
  tabs (for example before the first roster frame), the dock surface's empty
  root pane shows the `emptyPane` message with the same-height tab strip, the
  add-terminal control at the left end where tabs would start and the
  embedder's new-terminal, shell and close controls at the right. A terminal
  the panel asked to close is hidden at once and filtered out until the
  Session roster drops it, so a stale roster frame cannot recreate the
  disposed terminal view (which would render the pane's `missingTerminal`
  fallback with its full-width New terminal button).
  Layout is not persisted: terminals are Host-owned and reopen from the roster.
- **Seats** — the panel occupies the root-scoped `shell.bottom` seat (free in
  the default profile), so it stays mounted across session switches; the
  toggle registers on `conversation.session.header.utilities` with
  `order: 100`, which places it last, beside the right-sidebar toggle in the
  header corner. A `worktree.terminals.toggle` shortcut completes the face.
- **Holds** — every running scoped terminal is held through
  `remote.terminal.retain` while the panel is open, because the sidebar's own
  `retainTabs` reconciliation releases holds that are not sidebar tabs.

Closing a tab goes through `webTerminals.close`, the same path the sidebar's
close handler uses, so the process ends and the close request is persisted for
retry. Processes remain owned by their Session and end with it or the host.

## Built-in worktree support

The desktop profile bundles `@deepseek-ai/dsh-experimental-worktree` (service
`worktrees`) and `@deepseek-ai/dsh-experimental-tool-worktree` (agent tool
`create_worktree`). The built-in service creates checkouts under
`.agents/worktrees/` and moves the calling session's working directory into
them; it is Agent-scoped and does not register workspaces.

The two features cooperate rather than merge:

- **Distinct row ids** — the built-in bundle inserts `id: worktree`; this
  plugin uses `id: dsh-plugin-worktree`. Two rows sharing one id replace each
  other (the later insert wins), which would silently disable the agent tool.
- **Distinct checkout pools** — built-in: `.agents/worktrees/`; this plugin:
  `.dsh/worktrees/` on `dsh/<name>` branches. Both are ordinary git worktrees,
  so the hero picker lists both and neither plugin removes the other's
  checkout. Choosing an agent-created checkout only registers a Workspace for
  it; the agent tool keeps its own create/reclaim lifecycle.
- **Distinct lifecycles** — the delete dialog only offers git-worktree removal
  for paths under this plugin's configured directory; agent-created checkouts
  are left to the agent tool.
- **Native presentation** — the plugin adds the hero **Worktree** chip,
  creation, switching, and deletion; the sidebar keeps dsh's own workspace
  tree, where a worktree workspace appears under its repository.
- **No init-hook overlap** — `initCommand` runs only after this plugin's
  `worktree/create`. Checkouts made by the built-in agent tool or external
  `git worktree add` are not initialized by it.

The client half requires the `slots`, `workspaces`, `connection`, `locale`, and
`uiWorkspace` Cordis services. It is built against the dsh 0.2 client surface,
where the client bundles declare the packages they consume individually (the
0.1 `@deepseek-ai/dsh-client-runtime` aggregate no longer exists). The plugin
targets both `0.2.1-rc.5` and `0.2.2-rc.5` cores.

## dsh 0.2 compatibility notes

The 0.2 client core changed five things this plugin depends on:

- **Session selection** — `SessionListState.current` was removed. The main
  Conversation now marks the selected Session with a `mainView` retain count
  on `sessions.byId[id].retainedBy`, so the hero resolves the current Session
  from that marker (the same rule ui-workspace and ui-session use) and keeps a
  fallback for 0.1 cores.
- **Directory picking** — `IWorkspaces.pickDirectory()` moved to
  `UiWorkspace.pickDirectory()`; the client injects `uiWorkspace` and reports a
  clear error if the capability is absent.
- **Modal** — `Modal` now requires `closeLabel` and owns initial focus. The
  worktree name input uses the modal’s `data-modal-autofocus` hook instead of
  React `autoFocus` so focus is restored to the picker on close.
- **Icons** — the primitive icon names gained size suffixes
  (`IconFolderCloseRegular`, `IconPlusOutlineRegular`) in place of the old
  `…16` names.
- **Menu anchoring** — `0.2.2` replaced `Menu.getAnchorRect` with CSS anchor
  positioning from `anchorRef` (an external trigger element) or `anchorPoint`
  (a pointer point); the old callback is silently ignored. Both hero menus
  forward `anchorRef` *and* the legacy callback, so either core positions the
  portaled list on its own chip. Without the ref, `Menu` has no anchor element:
  it seats the list on the empty wrapper span it renders in place of
  `anchor: null`, which is why the workspace dropdown used to open under the
  Worktree chip instead of the Workspace chip.

The host half is unchanged: `TypertRemoteService` still publishes the
`worktree` namespace with the same `Remote` markers, and the gateway’s source
(signature-derived) descriptor mode still serves hand-written services.

## Safety rails

- Worktree names are validated: relative, safe segments, no `.` or `..`, max
  64 characters.
- Worktree paths are resolved under the configured worktrees directory; a path
  that escapes it is rejected.
- Deleting a worktree only removes paths registered in
  `git worktree list --porcelain` and under the configured worktrees directory.
- Branch deletion uses `git branch -d`, so git refuses to delete branches with
  unmerged commits; the client surfaces that as “branch kept”.
- A failed `initCommand` leaves its checkout and branch in place rather than
  rolling back, so setup diagnostics are preserved; it rejects the RPC before
  the client can open a session in that worktree.
