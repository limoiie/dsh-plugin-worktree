import assert from "node:assert/strict";
import { before, test } from "node:test";

let client;

/** Primitives handle the render-level tests identify `Menu` elements by. */
const primitives = {
  Button: {},
  IconFolderCloseRegular: {},
  IconPlusOutlineRegular: {},
  Input: {},
  Menu: {},
  Modal: {},
  Toast: {},
};

before(async () => {
  let factory;
  const previousWindow = globalThis.window;

  globalThis.window = {
    __ModuleLoader__: {
      load(handoff) {
        factory = handoff.factory;
      },
    },
  };

  try {
    await import(new URL("../lib/client.js", import.meta.url).href);
  } finally {
    if (previousWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = previousWindow;
    }
  }

  assert.ok(factory, "client bundle did not register a factory");

  const requireStub = (spec) => {
    switch (spec) {
      case "react":
        return {
          Fragment: Symbol("Fragment"),
          isValidElement: () => false,
          useCallback: (fn) => fn,
          useEffect() {},
          useId: () => "panel-id",
          useLayoutEffect() {},
          useMemo: (fn) => fn(),
          useRef: (initial) => ({ current: initial }),
          useState: (initial) => [initial, () => {}],
        };
      case "react/jsx-runtime":
        return {
          Fragment: Symbol("Fragment"),
          jsx: (...args) => ({ kind: "jsx", args }),
          jsxs: (...args) => ({ kind: "jsxs", args }),
        };
      case "react-dom/client":
        return {
          createRoot() {
            return { render() {}, unmount() {} };
          },
        };
      case "@deepseek-ai/dsh-client-ui-primitives":
        return primitives;
      case "@deepseek-ai/dsh-client-ui-dockkit/client": {
        // A minimal DockController: records the intents the panel drives and mirrors tabs.
        class FakeDock {
          constructor() {
            this.tabs = {};
            this.listeners = new Set();
            this.expanded = false;
            this.ops = [];
            this.panes = ["pane1"];
            this.activePaneId = "pane1";
          }
          setExpanded(value) { this.expanded = value; }
          subscribe(listener) { this.listeners.add(listener); return () => this.listeners.delete(listener); }
          getSnapshot() {
            return {
              state: { tabs: this.tabs, nodes: {}, panes: this.panes, expanded: this.expanded, activePaneId: this.activePaneId },
              canSplit: Object.keys(this.tabs).length > 0,
            };
          }
          emit() { for (const listener of this.listeners) listener(); }
          openContent(input) {
            const id = "tab" + (Object.keys(this.tabs).length + 1);
            this.tabs[id] = { id, ...input, paneId: input.paneId ?? "pane1" };
            this.ops.push(["open", input.contentId, input.paneId]);
            this.emit();
            return id;
          }
          closeTab(id) {
            this.ops.push(["close", this.tabs[id]?.contentId]);
            delete this.tabs[id];
            this.emit();
          }
          focusTab(id) { this.ops.push(["focus", id]); }
          focusPane(id) {
            this.ops.push(["focusPane", id]);
            this.activePaneId = id;
            this.emit();
          }
          splitPane(paneId) {
            this.ops.push(["split", paneId]);
            this.panes.push("pane" + (this.panes.length + 1));
            this.emit();
            return true;
          }
        }
        const paneOf = (state, id) => ({ kind: "pane", id, tabs: Object.values(state.tabs).filter((tab) => tab.paneId === id).map((tab) => tab.id) });
        return {
          DockController: FakeDock, DockSurface: () => null,
          getNode: paneOf, findTabPane: (state, id) => state.tabs[id]?.paneId,
          dockPaneIds: (state) => state.panes ?? [...new Set(Object.values(state.tabs).map((tab) => tab.paneId))],
          planSettle: () => [],
        };
      }
      default:
        throw new Error(`Unexpected require in client bundle: ${spec}`);
    }
  };

  client = factory(requireStub);
  assert.ok(client.__test, "client bundle should expose __test helpers");
  assert.equal(typeof client.apply, "function");
  assert.deepEqual(client.inject, [
    "slots",
    "workspaces",
    "connection",
    "locale",
    "uiWorkspace",
    "webTerminals",
    "remote",
    "shortcuts",
    "sessions",
  ]);
});

const workspaces = {
  items: [
    { workspaceId: "root", title: "Repo", path: "/repo", worktree: false, sessionIds: ["s-main"] },
    { workspaceId: "wt-a", path: "/repo/.dsh/worktrees/feat-a", worktree: true, worktreeName: "feat-a", sessionIds: ["s-1", "s-2"] },
  ],
};
const sessions = {
  byId: {
    "s-main": { id: "s-main", cwd: "/repo", displayTitle: "Main" },
    "s-1": { id: "s-1", cwd: "/repo/.dsh/worktrees/feat-a", displayTitle: "Feature A" },
    "s-2": { id: "s-2", cwd: "/repo/.dsh/worktrees/feat-a/", displayTitle: "  " },
    "s-forge": { id: "s-forge", cwd: "/repo", displayTitle: "Forge", projectionValues: { sessionWorktree: { path: "/repo/.dsh/worktrees/forge" } } },
    "s-blank": { id: "s-blank", displayTitle: "Blank" },
    "s-plain": { id: "s-plain", displayTitle: "Plain", cwd: "/elsewhere/project" },
  },
};

test("worktreeKeyOf keys a Session by its workspace, its recorded path, or its working directory", () => {
  const { worktreeKeyOf } = client.__test;

  assert.deepEqual(worktreeKeyOf("s-1", sessions, workspaces), {
    key: "workspace:wt-a", label: "feat-a", path: "/repo/.dsh/worktrees/feat-a",
  });
  // Trailing-slash cwd still matches the workspace path.
  assert.equal(worktreeKeyOf("s-2", sessions, workspaces)?.key, "workspace:wt-a");
  // The main checkout is a scope of its own, keyed by its workspace and named after it.
  assert.deepEqual(worktreeKeyOf("s-main", sessions, workspaces), { key: "workspace:root", label: "Repo", path: "/repo" });
  assert.deepEqual(worktreeKeyOf("s-forge", sessions, workspaces), {
    key: "path:/repo/.dsh/worktrees/forge", label: "forge", path: "/repo/.dsh/worktrees/forge",
  });
  // A Session without a workspace falls back to its working directory; one without either has no scope.
  assert.deepEqual(worktreeKeyOf("s-plain", sessions, workspaces), { key: "path:/elsewhere/project", label: "project", path: "/elsewhere/project" });
  assert.equal(worktreeKeyOf("s-blank", sessions, workspaces), null);
  assert.equal(worktreeKeyOf(undefined, sessions, workspaces), null);
  assert.equal(worktreeKeyOf("s-1", undefined, undefined), null);
});

test("worktreeKeyOf follows the Session's live working directory across a worktree move", () => {
  const { worktreeKeyOf, scopeSessionIds } = client.__test;
  const movedWorkspaces = {
    items: [
      { workspaceId: "root", title: "Repo", path: "/repo", worktree: false, sessionIds: ["s-moved", "s-sibling", "s-agent", "s-agent-sibling"] },
      { workspaceId: "wt-a", path: "/repo/.dsh/worktrees/feat-a", worktree: true, worktreeName: "feat-a", sessionIds: ["s-exited"] },
    ],
  };
  const movedSessions = {
    byId: {
      // Accounted to the main workspace, but the live directory is the worktree.
      "s-moved": { id: "s-moved", cwd: "/repo", displayTitle: "Moved", projectionValues: { workingDirectory: "/repo/.dsh/worktrees/feat-a" } },
      "s-sibling": { id: "s-sibling", cwd: "/repo", displayTitle: "Sibling", projectionValues: { workingDirectory: "/repo/.dsh/worktrees/feat-a/" } },
      // An agent-created worktree has no Workspace; its path is the scope.
      "s-agent": { id: "s-agent", cwd: "/repo", displayTitle: "Agent", projectionValues: { workingDirectory: "/repo/.agents/worktrees/agent-1" } },
      "s-agent-sibling": { id: "s-agent-sibling", cwd: "/repo", displayTitle: "Agent sibling", projectionValues: { workingDirectory: "/repo/.agents/worktrees/agent-1/" } },
      // Still accounted to the worktree workspace, but the live directory left it.
      "s-exited": { id: "s-exited", cwd: "/repo/.dsh/worktrees/feat-a", displayTitle: "Exited", projectionValues: { workingDirectory: "/repo" } },
      // A null projection falls back to the older workspace-membership rule.
      "s-null": { id: "s-null", cwd: "/repo", displayTitle: "Null", projectionValues: { workingDirectory: null } },
    },
  };

  assert.deepEqual(worktreeKeyOf("s-moved", movedSessions, movedWorkspaces), {
    key: "workspace:wt-a", label: "feat-a", path: "/repo/.dsh/worktrees/feat-a",
  });
  assert.equal(worktreeKeyOf("s-sibling", movedSessions, movedWorkspaces)?.key, "workspace:wt-a");
  assert.deepEqual(scopeSessionIds(worktreeKeyOf("s-moved", movedSessions, movedWorkspaces), movedSessions, movedWorkspaces), [
    "s-moved", "s-sibling",
  ]);
  assert.deepEqual(worktreeKeyOf("s-agent", movedSessions, movedWorkspaces), {
    key: "path:/repo/.agents/worktrees/agent-1", label: "agent-1", path: "/repo/.agents/worktrees/agent-1",
  });
  assert.equal(worktreeKeyOf("s-agent-sibling", movedSessions, movedWorkspaces)?.key, "path:/repo/.agents/worktrees/agent-1");
  assert.deepEqual(scopeSessionIds(worktreeKeyOf("s-agent", movedSessions, movedWorkspaces), movedSessions, movedWorkspaces), [
    "s-agent", "s-agent-sibling",
  ]);
  assert.deepEqual(worktreeKeyOf("s-exited", movedSessions, movedWorkspaces), {
    key: "workspace:root", label: "Repo", path: "/repo",
  });
  assert.equal(worktreeKeyOf("s-exited", movedSessions, movedWorkspaces)?.key, worktreeKeyOf("s-null", movedSessions, movedWorkspaces)?.key);
});

test("scopeSessionIds lists every Session of the worktree, sorted by list order", () => {
  const { scopeSessionIds, worktreeKeyOf } = client.__test;
  const scope = worktreeKeyOf("s-1", sessions, workspaces);

  assert.deepEqual(scopeSessionIds(scope, sessions, workspaces), ["s-1", "s-2"]);
  assert.deepEqual(scopeSessionIds(null, sessions, workspaces), []);
});

test("rosterEntries flattens rosters and keeps the panel's own view keys", () => {
  const { rosterEntries } = client.__test;
  const lists = new Map([
    ["s-2", [{ id: "t-b", title: "zsh", state: "running" }]],
    ["s-1", [{ id: "t-a", title: "dev server", state: "running" }, { id: null }]],
  ]);
  const own = new Map([
    ["s-2::t-b", { sessionId: "s-2", id: "t-b", key: "panel:new-1", contentId: "worktree-panel:new-1" }],
    ["s-1::t-new", { sessionId: "s-1", id: "t-new", key: "panel:new-2", contentId: "worktree-panel:new-2" }],
  ]);

  const entries = rosterEntries(["s-1", "s-2", "s-1"], lists, own, sessions);

  // Sessions sort by display title; "Feature A" precedes the id fallback of an untitled Session.
  // Listed rosters come first; a created terminal still awaiting its roster is appended.
  assert.deepEqual(entries.map((entry) => [entry.sessionId, entry.id]), [["s-1", "t-a"], ["s-2", "t-b"], ["s-1", "t-new"]]);
  assert.equal(entries[1].key, "panel:new-1", "a created tab keeps the key its view was minted under");
  assert.equal(entries[0].key, "panel:wt:t-a", "a listed terminal is recovered by its identity");
  assert.equal(entries[0].contentId, "wt:t-a");
  assert.equal(entries[1].sessionTitle, "s-2", "a Session without a title falls back to its id");
  assert.equal(entries[0].sessionTitle, "Feature A");
  assert.equal(entries[2].info, undefined);
  // A created tab of a Session outside the scope is not listed.
  assert.deepEqual(rosterEntries(["s-1"], lists, own, sessions).map((entry) => entry.id), ["t-a", "t-new"]);
});

test("the toggle counts running terminals of the scope and shows nothing at zero", () => {
  const { WorktreeTerminalsToggle } = client.__test;
  const render = (entries) => WorktreeTerminalsToggle({
    sessionId: "s-1",
    useSessions: (select) => select(sessions),
    useWorkspaces: (select) => select(workspaces),
    useUi: (select) => select({ open: false }),
    useTabs: (select) => select({ entries }),
    useShortcuts: () => undefined,
    t: (key) => key,
    actions: { toggle() {} },
  });
  const countOf = (element) => {
    const search = (node, seen = new Set()) => {
      if (node === null || typeof node !== "object" || seen.has(node)) return undefined;
      seen.add(node);
      if (node.kind === "jsx" && node.args?.[1]?.className === "dshwt-count") return node.args[1].children;
      for (const value of Array.isArray(node) ? node : Object.values(node)) {
        if (typeof value === "symbol" || typeof value === "function") continue;
        const found = search(value, seen);
        if (found !== undefined) return found;
      }
      return undefined;
    };
    return search(element);
  };
  const running = { rosterKey: "s-1::t", sessionId: "s-1", id: "t", key: "panel:wt:t", contentId: "wt:t", info: { state: "running" }, sessionTitle: "Feature A" };
  const exited = { ...running, rosterKey: "s-1::x", id: "x", info: { state: "exited" } };
  const creating = { ...running, rosterKey: "s-1::n", id: "n", info: undefined };
  assert.equal(countOf(render([running, exited, creating])), "2", "running and creating terminals count; exited ones do not");
  assert.equal(countOf(render([exited])), undefined, "no count at zero");
  assert.equal(countOf(render([])), undefined);
});

test("terminalTitleOf prefers a renamed title and falls back to the shell", () => {
  const { terminalTitleOf } = client.__test;

  assert.equal(terminalTitleOf({ info: { title: " dev " } }, "zsh"), "dev");
  assert.equal(terminalTitleOf({ info: { title: "  " } }, "zsh"), "zsh");
  assert.equal(terminalTitleOf(undefined, "zsh"), "zsh");
});

test("the terminal panel keeps the dock tab strip when the checkout has no terminals", () => {
  const { WorktreeTerminalPanel } = client.__test;
  const sessionState = {
    byId: {
      "s-1": {
        id: "s-1", cwd: "/repo", displayTitle: "Feature", retainedBy: { mainView: 1 },
        projectionValues: { workingDirectory: "/repo/.dsh/worktrees/feat-a" },
      },
    },
  };
  const workspaceState = {
    items: [{ workspaceId: "wt-a", path: "/repo/.dsh/worktrees/feat-a", worktree: true, worktreeName: "feat-a", sessionIds: ["s-1"] }],
  };
  const element = WorktreeTerminalPanel({
    useSessions: (select) => select(sessionState),
    useTheme: (select) => select({}),
    useUi: (select) => select({ open: true, height: 35, active: {} }),
    useTabs: (select) => select({ entries: [] }),
    useWorkspaces: (select) => select(workspaceState),
    useLayout: (select) => select({ state: { tabs: {}, nodes: {} }, canSplit: true }),
    t: (key) => `worktree.${key}`,
    view: () => { throw new Error("an empty panel must not request a terminal view"); },
    launchShells: () => new Promise(() => {}),
    selectShell() {},
    rename() {},
    dock: { focusTab() {}, focusPane() {}, closeTab() {}, duplicateTab() {}, placeTab() {}, dropTab() {}, resizeSplit() {} },
    actions: {
      toggle() {}, setHeight() {}, setScope() {}, createTerminal() {}, closeTerminal() {},
      settle() {}, splitPane() {}, touchPane() {},
    },
  });
  const find = (value, predicate, seen = new Set()) => {
    if (value === null || typeof value !== "object" || seen.has(value)) return undefined;
    seen.add(value);
    if (value.kind === "jsx" && predicate(value)) return value;
    for (const child of Array.isArray(value) ? value : Object.values(value)) {
      if (typeof child === "symbol" || typeof child === "function") continue;
      const found = find(child, predicate, seen);
      if (found !== undefined) return found;
    }
    return undefined;
  };

  const surface = find(
    element,
    (node) => typeof node.args?.[0] === "function"
      && node.args?.[1]?.labels?.emptyPane === "worktree.panel.empty",
  );
  assert.ok(surface, "the empty checkout renders the dock surface, not a replacement toolbar");
  assert.equal(typeof surface.args[1].canAddTab, "function", "the strip's lead add control stays available");
  assert.equal(
    find(element, (node) => node.args?.[1]?.["data-worktree-terminal-empty"] !== undefined),
    undefined,
    "no separate empty toolbar is rendered",
  );
});

test("the panel controller scopes rosters, keeps own tabs and toggles persisted state", () => {
  const { createTerminalPanelController } = client.__test;
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, value),
  };
  const watched = [];
  const rosterListeners = new Map();
  const views = new Map();
  const webTerminals = {
    watch(sessionId, listener) {
      rosterListeners.set(sessionId, listener);
      watched.push(sessionId);
      listener([{ id: `t-${sessionId}`, title: "zsh", state: "running" }]);
      return () => watched.splice(watched.indexOf(sessionId), 1);
    },
    view(sessionId, key, contentId, id) {
      const model = views.get(key) ?? {
        id: id ?? `new-${key}`, state: { subscribe: () => () => {}, getSnapshot: () => ({}) }, dispose() {},
        rename() {}, mount() { return () => {}; },
      };
      views.set(key, model);
      return model;
    },
    close() {},
  };
  const streams = [];
  const ctx = {
    sessions: { list: { getSnapshot: () => sessions } },
    remote: {
      $stream: (options) => {
        const stream = { options, dispose: async () => {}, async [Symbol.asyncIterator]() {} };
        streams.push(stream);
        return stream;
      },
      terminal: { retain: () => {} },
    },
  };

  const controller = createTerminalPanelController(ctx, webTerminals);
  assert.equal(controller.isOpen(), false);
  controller.toggle();
  assert.equal(controller.isOpen(), true);
  assert.equal(JSON.parse(store.get("dsh.worktree.terminals.v1.open")), true);

  // The scope is watched while the panel is closed too (the toggle counts its terminals), without holds.
  controller.setScope(["s-1", "s-2"]);
  assert.deepEqual(watched, ["s-1", "s-2"]);
  assert.deepEqual(controller.tabs.getSnapshot().entries.map((entry) => entry.id), ["t-s-1", "t-s-2"]);
  assert.equal(controller.runningCount(), 2);
  assert.equal(streams.length, 0);
  // Every running terminal of the scope is held against idle reclamation only while the panel shows.
  controller.setScope(["s-1", "s-2"], true);
  assert.equal(streams.length, 2);
  controller.setScope(["s-1", "s-2"], false);
  assert.equal(streams.length, 2, "releasing goes through the stream disposers, not new streams");
  controller.setScope(["s-1", "s-2"], true);

  controller.createTerminal("s-1", "/bin/zsh");
  const own = controller.tabs.getSnapshot().entries.find((entry) => entry.key.startsWith("panel:worktree-panel:new-"));
  assert.ok(own, "a created terminal is listed before its roster arrives");
  assert.equal(controller.isActive(own.rosterKey), true);

  // The roster mirrors into the docking tree; a created terminal is revealed in its pane.
  const dock = controller.dock;
  assert.deepEqual(dock.ops.slice(0, 2), [["open", "s-1::t-s-1", undefined], ["open", "s-2::t-s-2", undefined]], "listed terminals open as background tabs");
  const docked = Object.values(dock.getSnapshot().state.tabs).map((tab) => tab.contentId);
  assert.ok(docked.includes("s-1::t-s-1") && docked.includes("s-2::t-s-2"), "every listed terminal has a tab");
  assert.equal(docked.length, 3, "the terminal the panel created earlier has one too");
  assert.ok(!docked.some((key) => key.startsWith("guide:")), "no guide tabs are seeded");
  controller.createTerminal("s-2", undefined, "pane2");
  assert.deepEqual(dock.ops.at(-1), ["open", controller.tabs.getSnapshot().entries.at(-1).rosterKey, "pane2"]);
  controller.closeTerminal({ rosterKey: "s-1::t-s-1", sessionId: "s-1", key: "panel:wt:t-s-1", contentId: "wt:t-s-1", id: "t-s-1" });
  assert.deepEqual(dock.ops.at(-1), ["close", "s-1::t-s-1"], "a closed terminal leaves the panel immediately");
  assert.ok(
    !controller.tabs.getSnapshot().entries.some((entry) => entry.id === "t-s-1"),
    "the closing tab stays hidden while the Host roster still lists it",
  );
  rosterListeners.get("s-1")([]); // the Host's roster frame without the closed terminal
  assert.ok(!controller.tabs.getSnapshot().entries.some((entry) => entry.id === "t-s-1"));

  assert.equal(controller.runningCount(), 3, "a terminal the panel is creating counts until its state is known");
  controller.setScope([]);
  assert.equal(watched.length, 0);
  assert.equal(controller.runningCount(), 0);
  assert.deepEqual(controller.tabs.getSnapshot().entries, []);
  controller.dispose();
  delete globalThis.localStorage;
});

test("the terminal panel groups terminals by their own launch directory, not the Session's current one", () => {
  const { createTerminalPanelController, scopeWatchSessionIds, worktreeKeyOf } = client.__test;
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, value),
  };
  const main = "/repo";
  const checkout = "/repo/.dsh/worktrees/feat-a";
  const workspaces = {
    items: [
      { workspaceId: "root", title: "Repo", path: main, worktree: false, sessionIds: ["s-main", "s-work"] },
      { workspaceId: "wt-a", path: checkout, worktree: true, worktreeName: "feat-a", sessionIds: ["s-left"] },
    ],
  };
  const sessions = {
    byId: {
      "s-main": { id: "s-main", cwd: main, displayTitle: "Main", projectionValues: { workingDirectory: main } },
      "s-work": { id: "s-work", cwd: main, displayTitle: "Work", projectionValues: { workingDirectory: checkout } },
      "s-left": { id: "s-left", cwd: checkout, displayTitle: "Left", projectionValues: { workingDirectory: main } },
    },
  };

  const worktreeScope = worktreeKeyOf("s-work", sessions, workspaces);
  assert.deepEqual(
    scopeWatchSessionIds(worktreeScope, sessions, workspaces),
    ["s-work", "s-left"],
    "a Session working here and a Workspace member that left are both watched",
  );

  const rosters = {
    "s-main": [{ id: "m-main", title: "main", state: "running", cwd: main }],
    "s-work": [
      { id: "w-here", title: "here", state: "running", cwd: checkout },
      { id: "w-old", title: "old", state: "running", cwd: main },
    ],
    "s-left": [
      { id: "l-here", title: "still", state: "running", cwd: checkout },
      { id: "l-new", title: "new main", state: "running", cwd: main },
    ],
  };
  const webTerminals = {
    watch(sessionId, listener) {
      listener(rosters[sessionId] ?? []);
      return () => {};
    },
    view(sessionId, key, contentId, id) {
      return {
        id: id ?? `new-${key}`,
        state: { subscribe: () => () => {}, getSnapshot: () => ({}) }, dispose() {},
        rename() {}, mount() { return () => {}; },
      };
    },
    close() {},
  };
  let streams = 0;
  const ctx = {
    sessions: { list: { getSnapshot: () => sessions } },
    remote: {
      $stream: () => {
        streams += 1;
        return { options: {}, dispose: async () => {}, async [Symbol.asyncIterator]() {} };
      },
      terminal: { retain: () => {} },
    },
  };

  const controller = createTerminalPanelController(ctx, webTerminals);
  controller.setScope(["s-work", "s-left"], true, checkout);
  const ids = () => controller.tabs.getSnapshot().entries.map((entry) => entry.id);
  assert.deepEqual(ids().sort(), ["l-here", "w-here"], "only terminals launched in the shown checkout are listed");
  assert.equal(controller.runningCount(), 2);
  assert.equal(streams, 2, "only those running terminals are held");

  controller.createTerminal("s-work", "/bin/zsh");
  const created = controller.tabs.getSnapshot().entries.find((entry) => entry.info === undefined);
  assert.equal(created.cwd, checkout, "a panel-created terminal belongs to the checkout it was launched in");
  assert.equal(controller.tabs.getSnapshot().entries.length, 3);

  controller.setScope(["s-main", "s-work", "s-left"], false, main);
  assert.deepEqual(ids().sort(), ["l-new", "m-main", "w-old"], "terminals that stayed in main belong to the main scope");

  controller.setScope(["s-work", "s-left"], false, checkout);
  assert.ok(ids().includes(created.id), "a terminal launched in the checkout returns to its scope after a switch");
  assert.ok(ids().includes("w-here") && ids().includes("l-here"));
  assert.ok(!ids().includes("w-old") && !ids().includes("l-new"));

  controller.dispose();
  delete globalThis.localStorage;
});

test("an empty open panel creates a terminal, a split creates one, and closing the last closes the panel", () => {
  const { createTerminalPanelController } = client.__test;
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, value),
  };
  const checkout = "/repo";
  const sessionState = {
    byId: {
      "s-1": {
        id: "s-1", cwd: checkout, displayTitle: "Main", retainedBy: { mainView: 1 },
        projectionValues: { workingDirectory: checkout },
      },
    },
  };
  const watched = [];
  const webTerminals = {
    watch(sessionId, listener) {
      watched.push(sessionId);
      listener([]);
      return () => watched.splice(watched.indexOf(sessionId), 1);
    },
    view(sessionId, key, contentId, id) {
      return {
        id: id ?? `new-${key}`,
        state: { subscribe: () => () => {}, getSnapshot: () => ({}) }, dispose() {},
        rename() {}, mount() { return () => {}; },
      };
    },
    close() {},
  };
  const ctx = {
    sessions: { list: { getSnapshot: () => sessionState } },
    remote: {
      $stream: () => ({ options: {}, dispose: async () => {}, async [Symbol.asyncIterator]() {} }),
      terminal: { retain: () => {} },
    },
  };
  const controller = createTerminalPanelController(ctx, webTerminals);
  controller.setScope(["s-1"], false, checkout);
  assert.equal(controller.isOpen(), false);
  assert.equal(controller.tabs.getSnapshot().entries.length, 0);

  controller.toggle();
  assert.equal(controller.isOpen(), true);
  const first = controller.tabs.getSnapshot().entries[0];
  assert.ok(first, "opening an empty panel creates a terminal");
  assert.equal(first.cwd, checkout);

  controller.splitPane("pane1");
  assert.equal(controller.tabs.getSnapshot().entries.length, 2, "splitting creates a terminal in the new pane");
  const dockedPanes = Object.values(controller.layout.getSnapshot().state.tabs).map((tab) => tab.paneId);
  assert.deepEqual(dockedPanes, ["pane1", "pane2"]);

  const second = controller.tabs.getSnapshot().entries[1];
  controller.closeTerminal(first);
  assert.equal(controller.isOpen(), true, "a remaining terminal keeps the panel open");
  controller.closeTerminal(second);
  assert.equal(controller.tabs.getSnapshot().entries.length, 0);
  assert.equal(controller.isOpen(), false, "closing the last terminal closes the panel");

  controller.toggle();
  assert.equal(controller.isOpen(), true);
  assert.equal(controller.tabs.getSnapshot().entries.length, 1, "reopening the empty panel creates a new terminal");
  assert.equal(watched.length, 1, "one roster stream is shared while the panel reopens");

  controller.dispose();
  delete globalThis.localStorage;
});

test("pathBasename handles separators and trailing slashes", () => {
  const { pathBasename } = client.__test;

  assert.equal(pathBasename("/repo/.dsh/worktrees/feat/x"), "x");
  assert.equal(pathBasename("/repo/"), "repo");
  assert.equal(pathBasename("C:\\repo\\worktrees\\feat"), "feat");
  assert.equal(pathBasename(""), "");
  assert.equal(pathBasename(null), null);
  assert.equal(pathBasename(undefined), undefined);
});

test("worktreePathInfo recognizes worktree paths", () => {
  const { worktreePathInfo } = client.__test;

  assert.deepEqual(worktreePathInfo("/repo/.dsh/worktrees/feat/x"), {
    rootPath: "/repo",
    name: "feat/x",
  });
  assert.deepEqual(worktreePathInfo("C:\\repo\\.dsh\\worktrees\\feat"), {
    rootPath: "C:/repo",
    name: "feat",
  });
  assert.equal(worktreePathInfo("/repo/plain"), null);
  assert.equal(worktreePathInfo("/.dsh/worktrees/x"), null);
  assert.equal(worktreePathInfo("/repo/.dsh/worktrees/"), null);
  assert.equal(worktreePathInfo(null), null);
});

test("isWorktreePath matches the same rule", () => {
  const { isWorktreePath } = client.__test;

  assert.equal(isWorktreePath("/repo/.dsh/worktrees/feat/x"), true);
  assert.equal(isWorktreePath("/repo/plain"), false);
});

test("samePath normalizes separators and trailing slashes", () => {
  const { samePath } = client.__test;

  assert.equal(samePath("/repo/.dsh/worktrees/feat/x/", "/repo/.dsh/worktrees/feat/x"), true);
  assert.equal(samePath("C:\\repo\\worktrees\\feat", "C:/repo/worktrees/feat"), true);
  assert.equal(samePath("c:/repo/worktrees/feat", "C:/repo/worktrees/feat"), true);
  assert.equal(samePath("/repo/a", "/repo/b"), false);
  assert.equal(samePath(undefined, "/repo"), false);
});

test("worktreeMenuState turns probed git worktrees into picker rows", () => {
  const { worktreeMenuState } = client.__test;
  const workspaces = [
    { workspaceId: "root", path: "/repo", title: "Repo", worktree: false },
    {
      workspaceId: "wt",
      path: "/repo/.dsh/worktrees/feat/x",
      title: "x",
      worktree: true,
      worktreeName: "feat/x",
      rootPath: "/repo",
    },
  ];
  const probe = {
    root: "/repo",
    repoRoot: "/repo",
    worktrees: [
      { path: "/repo", branch: "main", main: true, managed: false, prunable: false, name: "main" },
      {
        path: "/repo/.dsh/worktrees/feat/x",
        branch: "dsh/feat/x",
        main: false,
        managed: true,
        prunable: false,
        name: "feat/x",
      },
      {
        path: "/repo/.agents/worktrees/agent-1",
        branch: "dsh-agent-1",
        main: false,
        managed: false,
        prunable: false,
        name: "dsh-agent-1",
      },
      {
        path: "/repo/gone",
        branch: null,
        main: false,
        managed: false,
        prunable: true,
        name: "gone",
      },
    ],
  };

  const model = worktreeMenuState({
    workspacePath: "/repo",
    rootPath: "/repo",
    probe,
    workspaces,
    mainLabel: "Main",
  });

  assert.equal(model.probed, true);
  assert.equal(model.repoRoot, "/repo");
  assert.deepEqual(
    model.items.map((item) => [item.id, item.label, item.main, item.workspaceId]),
    [
      ["root", "Main", true, "root"],
      ["wt", "feat/x", false, "wt"],
      ["::worktree:/repo/.agents/worktrees/agent-1", "dsh-agent-1", false, undefined],
    ],
  );
});

test("worktreeMenuState falls back to registered workspaces for a stale probe", () => {
  const { worktreeMenuState } = client.__test;
  const workspaces = [
    { workspaceId: "root", path: "/repo", title: "Repo", worktree: false },
    {
      workspaceId: "wt",
      path: "/repo/.dsh/worktrees/feat/x",
      title: "x",
      worktree: true,
      worktreeName: "feat/x",
      rootPath: "/repo",
    },
    {
      workspaceId: "other",
      path: "/other/.dsh/worktrees/feat/y",
      title: "y",
      worktree: true,
      worktreeName: "feat/y",
      rootPath: "/other",
    },
  ];
  const model = worktreeMenuState({
    workspacePath: "/repo",
    rootPath: "/repo",
    probe: { root: "/other", repoRoot: "/other", worktrees: [] },
    workspaces,
    mainLabel: "Main",
  });

  assert.equal(model.probed, false);
  assert.equal(model.repoRoot, "/repo");
  assert.deepEqual(model.items.map((item) => item.id), ["root", "wt"]);
});

test("currentSessionIdOf reads the 0.2 mainView retain marker", () => {
  const { currentSessionIdOf } = client.__test;

  assert.equal(
    currentSessionIdOf({
      byId: {
        blank: { id: "blank", retainedBy: { mainView: 0 } },
        open: { id: "open", retainedBy: { mainView: 1 } },
      },
    }),
    "open",
  );
  assert.equal(currentSessionIdOf({ byId: { blank: { retainedBy: {} } } }), undefined);
});

test("currentSessionIdOf prefers the 0.1 current field when present", () => {
  const { currentSessionIdOf } = client.__test;

  assert.equal(
    currentSessionIdOf({
      current: "selected",
      byId: {
        selected: { id: "selected", retainedBy: {} },
        retained: { id: "retained", retainedBy: { mainView: 1 } },
      },
    }),
    "selected",
  );
  assert.equal(currentSessionIdOf(undefined), undefined);
});

test("decorateWorkspaceSnapshot marks worktree workspaces without rewriting titles", () => {
  const { decorateWorkspaceSnapshot } = client.__test;
  const source = {
    items: [
      { path: "/repo", title: "Repo", workspaceId: "root", sessionIds: [] },
      { path: "/repo/.dsh/worktrees/feat/x", title: "x", workspaceId: "wt", sessionIds: [] },
    ],
  };

  const result = decorateWorkspaceSnapshot(source);

  assert.equal(result.items[0].worktree, false);
  assert.equal(result.items[1].worktree, true);
  assert.equal(result.items[1].rootPath, "/repo");
  assert.equal(result.items[1].rootWorkspaceId, "root");
  assert.equal(result.items[1].rootWorkspaceTitle, "Repo");
  // dsh 0.2's rename dialog calls `title.trim()`; the worktree presentation
  // must never replace the native string title with a React node.
  assert.equal(result.items[1].title, "x");
  assert.equal(typeof result.items[1].title, "string");
});

test("decorateWorkspaceSnapshot falls back to the root path basename", () => {
  const { decorateWorkspaceSnapshot } = client.__test;
  const source = {
    items: [
      { path: "/repo/.dsh/worktrees/feature", title: "feature", workspaceId: "wt", sessionIds: [] },
    ],
  };

  const result = decorateWorkspaceSnapshot(source);
  assert.equal(result.items[0].rootWorkspaceTitle, "repo");
  assert.equal(result.items[0].title, "feature");
});

test("decorateWorkspaceSnapshot returns the same object when unchanged", () => {
  const { decorateWorkspaceSnapshot } = client.__test;
  const source = {
    items: [
      {
        path: "/repo/.dsh/worktrees/feature",
        title: "feature",
        worktree: true,
        worktreeName: "feature",
        rootPath: "/repo",
        rootWorkspaceId: undefined,
        rootWorkspaceTitle: "repo",
        sessionIds: [],
      },
    ],
  };

  assert.equal(decorateWorkspaceSnapshot(source), source);
});

/** Build the subset of a dsh 0.2 client Context that the plugin's apply uses. */
function makeClientContext(overrides = {}) {
  const effects = [];
  const injectedKeys = [];
  const registrations = [];
  const calls = [];
  const dictionaries = [];
  const shortcuts = [];

  const workspaces = {
    list: {
      getSnapshot: () => ({
        items: [
          { path: "/repo", title: "Repo", workspaceId: "root", sessionIds: [] },
          { path: "/repo/.dsh/worktrees/feat/x", title: "feat/x", workspaceId: "wt", sessionIds: [] },
        ],
      }),
      subscribe: () => () => {},
    },
    create: overrides.create ?? (async (input) => ({ workspaceId: "created", ...input })),
    archiveSession: overrides.archiveSession ?? (async () => {}),
  };

  const ctx = {
    effect(fn, label) {
      effects.push(label);
      return fn();
    },
    locale: {
      register(ns, dicts) {
        dictionaries.push({ ns, dicts });
        return () => {};
      },
      bind(ns) {
        return (key) => `${ns}.${key}`;
      },
    },
    workspaces,
    uiWorkspace:
      "uiWorkspace" in overrides
        ? overrides.uiWorkspace
        : { pickDirectory: async () => "/picked" },
    connection: {
      rpc: {
        call(...args) {
          calls.push(args);
          return overrides.call === undefined
            ? Promise.resolve({ ok: true, value: { path: "/created" } })
            : overrides.call(...args);
        },
      },
    },
    slots: {
      entries: () => [],
      subscribe: () => () => {},
      inject(key, callback) {
        injectedKeys.push(key);
        return callback();
      },
      register(options, component) {
        registrations.push({ options, component });
        return () => {};
      },
    },
    shortcuts: {
      register(command) {
        shortcuts.push(command);
        return () => {};
      },
      ...(overrides.shortcuts ?? {}),
    },
  };

  return { ctx, effects, injectedKeys, registrations, calls, dictionaries, shortcuts, workspaces };
}

test("apply registers the hero picker against dsh 0.2 slot options", () => {
  const { ctx, injectedKeys, registrations, dictionaries } = makeClientContext();

  client.apply(ctx);

  assert.deepEqual(injectedKeys, [
    "conversation.hero.workspace",
    "shell.bottom",
    "conversation.session.header.utilities",
  ]);
  assert.equal(registrations.length, 3);

  const [{ options, component }] = registrations;
  assert.equal(options.name, "conversation.hero.workspace");
  assert.equal(options.priority, -1);
  assert.equal(options.locale, "worktree");
  assert.equal(typeof options.inject, "function");
  assert.equal(typeof component, "function");

  // The terminal panel owns the bottom seat; its toggle is the last header utility.
  const [panel, toggle] = registrations.slice(1);
  assert.equal(panel.options.name, "shell.bottom");
  assert.equal(typeof panel.component, "function");
  const panelFace = panel.options.inject();
  assert.deepEqual(Object.keys(panelFace.hooks).sort(), ["layout", "shortcuts", "tabs", "ui", "workspaces"]);
  assert.deepEqual(Object.keys(panelFace.actions).sort(), ["closeTerminal", "createTerminal", "setActive", "setHeight", "setScope", "settle", "splitPane", "toggle", "touchPane"]);
  assert.equal(typeof panelFace.dock.getSnapshot, "function", "the panel embeds the docking controller");
  assert.equal(typeof panelFace.view, "function");
  assert.equal(typeof panelFace.actions.createTerminal, "function");
  assert.equal(toggle.options.name, "conversation.session.header.utilities");
  assert.equal(toggle.options.id, "worktree-terminals", "list slots require a cell id");
  assert.equal(toggle.options.order, 100);
  assert.equal(typeof toggle.options.inject().actions.toggle, "function");

  assert.equal(dictionaries.length, 1);
  assert.equal(dictionaries[0].ns, "worktree");
  assert.deepEqual(Object.keys(dictionaries[0].dicts).sort(), ["en", "zh"]);
  assert.deepEqual(
    Object.keys(dictionaries[0].dicts.zh).sort(),
    Object.keys(dictionaries[0].dicts.en).sort(),
  );
});

test("apply binds a live Backquote chord to the terminal panel on desktop", () => {
  const { ctx, shortcuts } = makeClientContext();

  client.apply(ctx);

  const shortcut = shortcuts.find((command) => command.id === "worktree.terminals.toggle");
  assert.ok(shortcut, "the terminal panel toggle registers a shortcut");
  // macOS reserves Command+Backquote for cycling windows and reports
  // Command+Option+Backquote as Dead, so use the non-dead Control+Shift chord.
  assert.deepEqual(shortcut.defaults["desktop:macos"], { code: "Backquote", modifiers: ["control", "shift"] });
  assert.deepEqual(shortcut.defaults["desktop:windows"], { code: "Backquote", modifiers: ["primary", "shift"] });
  assert.deepEqual(shortcut.defaults["desktop:linux"], { code: "Backquote", modifiers: ["primary", "shift"] });
});

test("the terminal shortcut focuses an open panel before it closes it", () => {
  const { ctx, shortcuts, registrations } = makeClientContext();
  ctx.sessions = {
    list: {
      getSnapshot: () => ({
        byId: { s1: { id: "s1", projectionValues: { workingDirectory: "/repo" } } },
        current: "s1",
      }),
    },
  };
  client.apply(ctx);

  const panelFace = registrations.find(({ options }) => options.name === "shell.bottom").options.inject();
  const toggle = shortcuts.find((command) => command.id === "worktree.terminals.toggle");
  const open = () => panelFace.hooks.ui.getSnapshot().open;
  const outside = { closest: () => null };
  const inside = { closest: (selector) => selector === '[data-worktree-terminals="open"]' ? {} : null };

  assert.equal(open(), false);
  toggle.resolve({ target: outside }).run();
  assert.equal(open(), true, "the shortcut opens a closed panel");

  toggle.resolve({ target: outside }).run();
  assert.equal(open(), true, "an open panel takes focus instead of closing");

  toggle.resolve({ target: inside }).run();
  assert.equal(open(), false, "the shortcut closes the panel when focus is already inside");
});

test("panel shortcuts map Mod+\\, Mod+N, Mod+W and Ctrl+H/L", () => {
  const gesture = (code, modifiers = {}) => ({
    code, control: false, alt: false, shift: false, meta: false, ...modifiers,
  });

  assert.equal(client.__test.panelShortcutAction(gesture("Backslash", { meta: true }), "macos"), "split");
  assert.equal(client.__test.panelShortcutAction(gesture("KeyN", { meta: true }), "macos"), "newTerminal");
  assert.equal(client.__test.panelShortcutAction(gesture("KeyW", { meta: true }), "macos"), "closeTab");
  assert.equal(client.__test.panelShortcutAction(gesture("KeyH", { control: true }), "macos"), "focusLeft");
  assert.equal(client.__test.panelShortcutAction(gesture("KeyL", { control: true }), "macos"), "focusRight");
  assert.equal(client.__test.panelShortcutAction(gesture("Backslash", { control: true }), "windows"), "split");
  assert.equal(client.__test.panelShortcutAction(gesture("KeyN", { control: true }), "linux"), "newTerminal");
  assert.equal(client.__test.panelShortcutAction(gesture("KeyW", { control: true }), "windows"), "closeTab");
  assert.equal(client.__test.panelShortcutAction(gesture("KeyN", { control: true }), "macos"), undefined);
  assert.equal(client.__test.panelShortcutAction(gesture("KeyH", { meta: true }), "macos"), undefined);
  assert.equal(client.__test.panelShortcutAction(gesture("Backslash", { meta: true, shift: true }), "macos"), undefined);
});

test("panel shortcuts intercept only while the terminal panel has focus", () => {
  const delegated = [];
  const registry = {
    dispatch(gesture, context, consume) {
      delegated.push(gesture.code);
      return { status: "pass" };
    },
  };
  const listeners = [];
  const { ctx, registrations } = makeClientContext({
    shortcuts: {
      platform: "macos",
      runtime: "desktop",
      registry,
    },
  });
  ctx.sessions = { list: { getSnapshot: () => ({ byId: {}, current: undefined }) } };

  const previousWindow = globalThis.window;
  globalThis.window = {
    addEventListener(type, listener, capture) {
      if (type === "keydown" && capture === true) listeners.push(listener);
    },
    removeEventListener() {},
  };
  try {
    client.apply(ctx);
    const panelFace = registrations.find(({ options }) => options.name === "shell.bottom").options.inject();
    panelFace.actions.toggle();

    const target = {
      closest: (selector) => selector === '[data-worktree-terminals="open"]' ? {} : selector === ".xterm" ? {} : null,
    };
    const outside = { closest: () => null };
    const gesture = (code, modifiers = {}) => ({
      code, control: false, alt: false, shift: false, meta: false, repeat: false, composing: false, defaultPrevented: false, ...modifiers,
    });
    const context = (element) => ({ target: element, region: "terminal", modal: null });

    let consumed = 0;
    const split = registry.dispatch(
      gesture("Backslash", { meta: true }), context(target), () => { consumed += 1; }
    );
    assert.equal(split.status, "handled");
    assert.equal(split.commandId, "worktree.terminals.split");
    assert.equal(consumed, 1);
    assert.deepEqual(panelFace.dock.ops[0], ["split", "pane1"]);
    assert.equal(delegated.length, 0);

    const outsideSplit = registry.dispatch(
      gesture("Backslash", { meta: true }), context(outside), () => { consumed += 1; }
    );
    assert.equal(outsideSplit.status, "pass");
    assert.deepEqual(delegated, ["Backslash"]);
    assert.equal(consumed, 1);

    // Control+H/L are captured before xterm can consume them as input.
    assert.equal(listeners.length, 1);
    panelFace.dock.focusPane("pane2");
    let prevented = 0;
    listeners[0]({
      code: "KeyH", ctrlKey: true, metaKey: false, altKey: false, shiftKey: false,
      repeat: false, isComposing: false, keyCode: 72, defaultPrevented: false, target,
      preventDefault() { prevented += 1; },
      stopPropagation() {},
    });
    assert.equal(panelFace.dock.activePaneId, "pane1");
    assert.equal(prevented, 1);
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});

test("apply decorates the workspace snapshot through the 0.2 list source", () => {
  const { ctx, workspaces } = makeClientContext();

  client.apply(ctx);

  const snapshot = workspaces.list.getSnapshot();
  assert.equal(snapshot.items[1].worktree, true);
  assert.equal(snapshot.items[1].rootPath, "/repo");
  assert.equal(snapshot.items[1].title, "feat/x");
});

test("injected face bridges worktree RPCs, directory picking, and workspace commands", async () => {
  const created = [];
  const archived = [];
  const { ctx, calls, registrations } = makeClientContext({
    uiWorkspace: { pickDirectory: async () => "/picked" },
    create: async (input) => {
      created.push(input);
      return { workspaceId: "created", ...input };
    },
    archiveSession: async (sessionId) => {
      archived.push(sessionId);
    },
  });

  client.apply(ctx);
  const face = registrations[0].options.inject();

  assert.equal(await face.pickDirectory(), "/picked");

  await face.listWorktrees("/repo");
  assert.deepEqual(calls[0], ["/api", "worktree/list", { args: { root: "/repo" } }, undefined]);

  await face.createWorktree("feat/x", "/repo", "dsh/feat/x");
  assert.deepEqual(calls[1], [
    "/api",
    "worktree/create",
    { args: { name: "feat/x", root: "/repo", branch: "dsh/feat/x" } },
    undefined,
  ]);

  await face.branchExists("main", "/repo");
  assert.deepEqual(calls[2], ["/api", "worktree/branchExists", { args: { branch: "main", root: "/repo" } }]);

  await face.createWorkspace({ path: "/repo/.dsh/worktrees/feat/y" });
  assert.deepEqual(created, [{ path: "/repo/.dsh/worktrees/feat/y" }]);

  await face.archiveSession("session-1");
  assert.deepEqual(archived, ["session-1"]);
});

test("listWorktrees surfaces RPC failures", async () => {
  const { ctx, registrations } = makeClientContext({
    call: async () => ({ ok: false, error: { message: "not a git repository" } }),
  });

  client.apply(ctx);
  const face = registrations[0].options.inject();

  await assert.rejects(face.listWorktrees("/plain"), /not a git repository/);
});

test("injected pickDirectory rejects clearly when the 0.2 capability is absent", async () => {
  const { ctx, registrations } = makeClientContext({ uiWorkspace: undefined });

  client.apply(ctx);
  const face = registrations[0].options.inject();

  await assert.rejects(face.pickDirectory(), /directory picking is unavailable/);
});

test("hero menus anchor to their own triggers on both Menu APIs", () => {
  const chip = { tagName: "BUTTON" };
  const anchorRef = { current: chip };
  const workspaces = [
    {
      workspaceId: "repo",
      path: "/repo",
      title: "Repo",
      worktree: false,
      sessionIds: [],
    },
  ];
  const sessions = { byId: {} };

  // Render the picker with stubbed hooks: jsx() records elements instead of
  // mounting them, so the returned tree exposes each Menu's props verbatim.
  const tree = client.__test.WorkspacePicker({
    anchorRef,
    selectedId: "repo",
    onPick() {},
    onClose() {},
    useSessions: (select) => select(sessions),
    useWorkspaces: (select) => select({ items: workspaces, phase: "ready" }),
    createWorkspace: async () => ({}),
    createWorktree: async () => ({}),
    branchExists: async () => false,
    listWorktrees: async () => ({ repoRoot: "/repo", worktrees: [] }),
    pickDirectory: async () => null,
    archiveSession: async () => {},
    t: (key) => key,
  });

  const children = tree.args[1].children;
  const menus = children
    .filter((child) => Array.isArray(child?.args) && child.args[0] === primitives.Menu)
    .map((child) => child.args[1]);

  assert.equal(menus.length, 2, "the picker renders one menu per chip");
  const [workspaceMenu, worktreeMenu] = menus;

  // dsh 0.2.2 positions the portaled list from `anchorRef`; dsh 0.2.1 reads
  // the removed `getAnchorRect` callback. Without the ref the workspace menu
  // falls back to Menu's own empty wrapper span and opens under the Worktree
  // chip instead of the Workspace chip.
  assert.equal(workspaceMenu.anchorRef, anchorRef);
  assert.equal(typeof workspaceMenu.getAnchorRect, "function");
  assert.equal(workspaceMenu.anchor, null);
  assert.equal(workspaceMenu.portal, true);

  assert.ok(worktreeMenu.anchorRef !== undefined, "the worktree menu exposes its own chip ref");
  assert.equal(worktreeMenu.anchorRef.current, null);
  assert.equal(typeof worktreeMenu.getAnchorRect, "function");
  assert.equal(worktreeMenu.portal, true);
});
