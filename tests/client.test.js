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
      default:
        throw new Error(`Unexpected require in client bundle: ${spec}`);
    }
  };

  client = factory(requireStub);
  assert.ok(client.__test, "client bundle should expose __test helpers");
  assert.equal(typeof client.apply, "function");
  assert.deepEqual(client.inject, ["slots", "workspaces", "connection", "locale", "uiWorkspace"]);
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
  };

  return { ctx, effects, injectedKeys, registrations, calls, dictionaries, workspaces };
}

test("apply registers the hero picker against dsh 0.2 slot options", () => {
  const { ctx, injectedKeys, registrations, dictionaries } = makeClientContext();

  client.apply(ctx);

  assert.deepEqual(injectedKeys, ["conversation.hero.workspace"]);
  assert.equal(registrations.length, 1);

  const [{ options, component }] = registrations;
  assert.equal(options.name, "conversation.hero.workspace");
  assert.equal(options.priority, -1);
  assert.equal(options.locale, "worktree");
  assert.equal(typeof options.inject, "function");
  assert.equal(typeof component, "function");

  assert.equal(dictionaries.length, 1);
  assert.equal(dictionaries[0].ns, "worktree");
  assert.deepEqual(Object.keys(dictionaries[0].dicts).sort(), ["en", "zh"]);
  assert.deepEqual(
    Object.keys(dictionaries[0].dicts.zh).sort(),
    Object.keys(dictionaries[0].dicts.en).sort(),
  );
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
