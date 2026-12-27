import assert from "node:assert/strict";
import { readFile, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative } from "node:path";
import test from "node:test";

import {
  branchExists,
  createGitWorktree,
  ensureGitExclude,
  listGitWorktrees,
  normalizeWorktreeName,
  parseWorktreeList,
  parseWorktreePorcelain,
  removeGitWorktree,
  resolveMainRepoRoot,
  resolveRepoRoot,
  resolveWorktreesDir,
  runGit,
} from "../lib/worktree.js";
import { makeTempDir, makeTempRepo } from "./helpers.js";

test("normalizeWorktreeName accepts valid names", () => {
  assert.equal(normalizeWorktreeName("feat"), "feat");
  assert.equal(normalizeWorktreeName("feat/okta-sso"), "feat/okta-sso");
  assert.equal(normalizeWorktreeName("  feat/okta-sso  "), "feat/okta-sso");
  assert.equal(normalizeWorktreeName("a.b-c_d"), "a.b-c_d");
});

test("normalizeWorktreeName rejects invalid names", () => {
  const invalid = [
    [null, /string/],
    [42, /string/],
    ["", /empty/],
    ["   ", /empty/],
    ["a".repeat(65), /at most 64/],
    ["/abs", /relative/],
    ["\\abs", /relative/],
    ["feat/name with space", /letters, digits/],
    ["feat;drop", /letters, digits/],
    [".", /must not contain/],
    ["..", /must not contain/],
    ["feat/../x", /must not contain/],
    ["feat//x", /letters, digits/],
    ["feat/.", /must not contain/],
  ];

  for (const [input, pattern] of invalid) {
    assert.throws(() => normalizeWorktreeName(input), pattern);
  }
});

test("normalizeWorktreeName accepts the maximum length", () => {
  const name = "a".repeat(64);
  assert.equal(normalizeWorktreeName(name), name);
});

test("runGit returns trimmed stdout", async (t) => {
  const repo = await makeTempRepo(t);
  assert.equal(await runGit(["rev-parse", "--show-toplevel"], repo), repo);
});

test("runGit throws a descriptive error on failure", async (t) => {
  const dir = await makeTempDir(t);
  await assert.rejects(() => runGit(["rev-parse", "--show-toplevel"], dir), /git .* failed/);
});

test("resolveRepoRoot resolves the repository top-level", async (t) => {
  const repo = await makeTempRepo(t);
  const nested = join(repo, "packages", "a");
  await import("node:fs/promises").then((fs) => fs.mkdir(nested, { recursive: true }));
  assert.equal(await resolveRepoRoot(nested), repo);
});

test("resolveRepoRoot rejects directories outside a repository", async (t) => {
  const dir = await makeTempDir(t);
  await assert.rejects(() => resolveRepoRoot(dir), /git .* failed/);
});

test("resolveMainRepoRoot returns the main working tree from a linked worktree", async (t) => {
  const repo = await makeTempRepo(t);
  const linked = await createGitWorktree({ root: repo, name: "feat/main-root" });

  assert.equal(await resolveMainRepoRoot(repo), repo);
  assert.equal(await resolveMainRepoRoot(linked.path), repo);
});

test("resolveMainRepoRoot rejects directories outside a repository", async (t) => {
  const dir = await makeTempDir(t);
  await assert.rejects(() => resolveMainRepoRoot(dir), /git .* failed/);
});

test("resolveWorktreesDir resolves relative and absolute paths", async (t) => {
  const repo = await makeTempRepo(t);
  assert.equal(resolveWorktreesDir(repo, undefined), join(repo, ".dsh/worktrees"));
  assert.equal(resolveWorktreesDir(repo, "custom/worktrees"), join(repo, "custom/worktrees"));
  assert.equal(resolveWorktreesDir(repo, "/tmp/absolute-worktrees"), "/tmp/absolute-worktrees");
});

test("ensureGitExclude adds the worktrees directory to .git/info/exclude", async (t) => {
  const repo = await makeTempRepo(t);
  const base = join(repo, ".dsh/worktrees");
  await ensureGitExclude(repo, base);

  const excludePath = join(repo, ".git", "info", "exclude");
  const exclude = await readFile(excludePath, "utf8");
  assert.match(exclude, /\/\.dsh\/worktrees\//);

  await ensureGitExclude(repo, base);
  const again = await readFile(excludePath, "utf8");
  assert.equal(again.match(/\/\.dsh\/worktrees\//g)?.length, 1);
});

test("ensureGitExclude ignores worktrees outside the repository", async (t) => {
  const repo = await makeTempRepo(t);
  const outside = await makeTempDir(t);
  await ensureGitExclude(repo, outside);

  const exclude = await readFile(join(repo, ".git", "info", "exclude"), "utf8");
  assert.doesNotMatch(exclude, new RegExp(outside.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
});

test("branchExists detects existing and missing branches", async (t) => {
  const repo = await makeTempRepo(t);
  assert.equal(await branchExists("main", repo), true);
  assert.equal(await branchExists("missing", repo), false);
  assert.equal(await branchExists("", repo), false);
  assert.equal(await branchExists(null, repo), false);
});

test("parseWorktreeList parses every worktree and its flags", () => {
  const porcelain = [
    "worktree /repo",
    "HEAD abc123",
    "branch refs/heads/main",
    "",
    "worktree /repo/.dsh/worktrees/feat/x",
    "HEAD def456",
    "branch refs/heads/dsh/feat/x",
    "",
    "worktree /repo/detached",
    "HEAD 012345",
    "detached",
    "locked maintenance",
    "",
    "worktree /repo/gone",
    "HEAD abc999",
    "detached",
    "prunable gitdir file points to non-existent location",
    "",
    "worktree /bare-repo",
    "HEAD abc000",
    "bare",
    "",
  ].join("\n");

  const entries = parseWorktreeList(porcelain);

  assert.equal(entries.length, 5);
  assert.deepEqual(entries[0], {
    path: "/repo",
    head: "abc123",
    branch: "main",
    detached: false,
    bare: false,
    locked: null,
    prunable: null,
  });
  assert.equal(entries[1].branch, "dsh/feat/x");
  assert.equal(entries[2].detached, true);
  assert.equal(entries[2].locked, "maintenance");
  assert.equal(entries[3].prunable, "gitdir file points to non-existent location");
  assert.equal(entries[4].bare, true);
});

test("parseWorktreeList tolerates CRLF porcelain output", () => {
  const entries = parseWorktreeList(
    "worktree /repo\r\nHEAD abc123\r\nbranch refs/heads/main\r\n\r\n",
  );

  assert.equal(entries.length, 1);
  assert.equal(entries[0].path, "/repo");
  assert.equal(entries[0].branch, "main");
});

test("parseWorktreePorcelain parses registered worktree branches", () => {
  const porcelain = [
    "worktree /repo/main",
    "HEAD abc123",
    "branch refs/heads/main",
    "",
    "worktree /repo/.dsh/worktrees/feat/x",
    "HEAD def456",
    "branch refs/heads/dsh/feat/x",
    "",
  ].join("\n");

  assert.deepEqual(parseWorktreePorcelain(porcelain, "/repo/.dsh/worktrees/feat/x"), {
    registered: true,
    branch: "dsh/feat/x",
  });
  assert.deepEqual(parseWorktreePorcelain(porcelain, "/repo/main"), {
    registered: true,
    branch: "main",
  });
  assert.deepEqual(parseWorktreePorcelain(porcelain, "/repo/unknown"), {
    registered: false,
    branch: null,
  });
});

test("listGitWorktrees reports the main checkout and managed worktrees", async (t) => {
  const repo = await makeTempRepo(t);
  const created = await createGitWorktree({ root: repo, name: "feat/listed" });

  const result = await listGitWorktrees({ root: repo });

  assert.equal(result.repoRoot, repo);
  assert.equal(result.worktrees.length, 2);
  assert.deepEqual(result.worktrees[0], {
    path: repo,
    branch: "main",
    main: true,
    managed: false,
    prunable: false,
    name: "main",
  });
  assert.deepEqual(result.worktrees[1], {
    path: created.path,
    branch: "dsh/feat/listed",
    main: false,
    managed: true,
    prunable: false,
    name: "feat/listed",
  });
});

test("listGitWorktrees includes checkouts outside the managed directory", async (t) => {
  const repo = await makeTempRepo(t);
  const outside = join(dirname(repo), `${basename(repo)}-outside-checkout`);
  t.after(() => import("node:fs/promises").then((fs) =>
    fs.rm(outside, { recursive: true, force: true })
  ));
  await runGit(["worktree", "add", "-b", "agent/checkout", outside, "HEAD"], repo);

  const result = await listGitWorktrees({ root: repo });
  const entry = result.worktrees.find((worktree) => worktree.path === outside);

  assert.ok(entry, "an external worktree should be listed");
  assert.equal(entry.managed, false);
  assert.equal(entry.name, "agent/checkout");
  assert.equal(entry.main, false);
});

test("listGitWorktrees resolves the repository root from inside a linked worktree", async (t) => {
  const repo = await makeTempRepo(t);
  const created = await createGitWorktree({ root: repo, name: "feat/nested" });

  const result = await listGitWorktrees({ root: created.path });

  assert.equal(result.repoRoot, repo);
  assert.deepEqual(result.worktrees.map((worktree) => worktree.path), [repo, created.path]);
});

test("listGitWorktrees respects a custom worktrees directory", async (t) => {
  const repo = await makeTempRepo(t);
  const created = await createGitWorktree({
    root: repo,
    worktreesDir: "custom/worktrees",
    name: "experiment",
  });

  const result = await listGitWorktrees({ root: repo, worktreesDir: "custom/worktrees" });
  const entry = result.worktrees.find((worktree) => worktree.path === created.path);

  assert.ok(entry);
  assert.equal(entry.managed, true);
  assert.equal(entry.name, "experiment");
});

test("listGitWorktrees rejects directories outside a repository", async (t) => {
  const dir = await makeTempDir(t);
  await assert.rejects(() => listGitWorktrees({ root: dir }), /git .* failed/);
});

test("createGitWorktree creates a worktree with a dsh branch", async (t) => {
  const repo = await makeTempRepo(t);
  const result = await createGitWorktree({ root: repo, name: "feat/okta-sso" });

  assert.equal(result.repoRoot, repo);
  assert.equal(result.branch, "dsh/feat/okta-sso");
  assert.equal(result.path, join(repo, ".dsh/worktrees/feat/okta-sso"));
  assert.equal(await branchExists("dsh/feat/okta-sso", repo), true);

  await stat(result.path);
});

test("createGitWorktree supports a custom worktreesDir and branch", async (t) => {
  const repo = await makeTempRepo(t);
  const result = await createGitWorktree({
    root: repo,
    worktreesDir: "custom/worktrees",
    name: "experiment",
    branch: "custom/exp",
  });

  assert.equal(result.path, join(repo, "custom/worktrees/experiment"));
  assert.equal(result.branch, "custom/exp");
  assert.equal(await branchExists("custom/exp", repo), true);
});

test("createGitWorktree from a worktree creates a flat sibling based on its HEAD", async (t) => {
  const repo = await makeTempRepo(t);
  const parent = await createGitWorktree({ root: repo, name: "feat/parent" });

  // Give the parent worktree a commit that main does not have; the child must
  // branch from this commit, not from main's HEAD.
  await writeFile(join(parent.path, "parent.txt"), "parent\n", "utf8");
  await runGit(["add", "parent.txt"], parent.path);
  await runGit(["commit", "-m", "parent commit"], parent.path);
  const parentHead = await runGit(["rev-parse", "HEAD"], parent.path);
  assert.notEqual(parentHead, await runGit(["rev-parse", "HEAD"], repo));

  const child = await createGitWorktree({ root: parent.path, name: "feat/child" });

  assert.equal(child.repoRoot, repo);
  assert.equal(child.path, join(repo, ".dsh/worktrees/feat/child"));
  assert.equal(relative(parent.path, child.path).startsWith(".."), true);
  assert.equal(await runGit(["rev-parse", "HEAD"], child.path), parentHead);

  const listed = await listGitWorktrees({ root: parent.path });
  assert.deepEqual(
    listed.worktrees.map((worktree) => worktree.path).sort(),
    [repo, parent.path, child.path].sort(),
  );
  assert.equal(listed.worktrees[0].main, true);
  assert.equal(listed.worktrees.slice(1).every((worktree) => worktree.main === false), true);

  // Probing from the child still reports the root project's whole flat set.
  const fromChild = await listGitWorktrees({ root: child.path });
  assert.deepEqual(
    fromChild.worktrees.map((worktree) => worktree.path).sort(),
    [repo, parent.path, child.path].sort(),
  );
  assert.equal(fromChild.repoRoot, repo);
});

test("createGitWorktree from an external worktree still uses the root project pool", async (t) => {
  const repo = await makeTempRepo(t);
  const outside = join(dirname(repo), `${basename(repo)}-external-parent`);
  t.after(() => import("node:fs/promises").then((fs) =>
    fs.rm(outside, { recursive: true, force: true })
  ));
  await runGit(["worktree", "add", "-b", "agent/parent", outside, "HEAD"], repo);

  const child = await createGitWorktree({ root: outside, name: "feat/from-external" });

  assert.equal(child.repoRoot, repo);
  assert.equal(child.path, join(repo, ".dsh/worktrees/feat/from-external"));
  assert.equal(relative(outside, child.path).startsWith(".."), true);
});

test("createGitWorktree rejects an existing branch", async (t) => {
  const repo = await makeTempRepo(t);
  await assert.rejects(
    () => createGitWorktree({ root: repo, name: "dup", branch: "main" }),
    /already exists/,
  );
});

test("createGitWorktree rejects invalid names before touching git", async (t) => {
  const repo = await makeTempRepo(t);
  await assert.rejects(
    () => createGitWorktree({ root: repo, name: "../escape" }),
    /must not contain/,
  );
});

test("removeGitWorktree removes a worktree and its branch", async (t) => {
  const repo = await makeTempRepo(t);
  const created = await createGitWorktree({ root: repo, name: "feat/cleanup" });

  const result = await removeGitWorktree({
    root: repo,
    path: created.path,
    deleteBranch: true,
  });

  assert.equal(result.removed, true);
  assert.equal(result.branch, "dsh/feat/cleanup");
  assert.equal(result.branchDeleted, true);
  assert.equal(result.branchDeleteRefused, false);
  assert.equal(await branchExists("dsh/feat/cleanup", repo), false);
  await assert.rejects(() => stat(created.path), /ENOENT/);
});

test("removeGitWorktree can keep the branch", async (t) => {
  const repo = await makeTempRepo(t);
  const created = await createGitWorktree({ root: repo, name: "feat/keep-branch" });

  const result = await removeGitWorktree({
    root: repo,
    path: created.path,
    deleteBranch: false,
  });

  assert.equal(result.removed, true);
  assert.equal(result.branchDeleted, false);
  assert.equal(await branchExists("dsh/feat/keep-branch", repo), true);
});

test("removeGitWorktree keeps unmerged branches and reports refusal", async (t) => {
  const repo = await makeTempRepo(t);
  const created = await createGitWorktree({ root: repo, name: "feat/unmerged" });

  const worktreeFile = join(created.path, "new-file.txt");
  await import("node:fs/promises").then((fs) =>
    fs.writeFile(worktreeFile, "change\n", "utf8"),
  );
  await runGit(["add", "new-file.txt"], created.path);
  await runGit(["commit", "-m", "worktree commit"], created.path);

  const result = await removeGitWorktree({
    root: repo,
    path: created.path,
    deleteBranch: true,
  });

  assert.equal(result.removed, true);
  assert.equal(result.branchDeleted, false);
  assert.equal(result.branchDeleteRefused, true);
  assert.equal(await branchExists("dsh/feat/unmerged", repo), true);
});

test("removeGitWorktree accepts a linked worktree as the lookup root", async (t) => {
  const repo = await makeTempRepo(t);
  const parent = await createGitWorktree({ root: repo, name: "feat/remove-parent" });
  const child = await createGitWorktree({ root: parent.path, name: "feat/remove-child" });

  const result = await removeGitWorktree({
    root: parent.path,
    path: child.path,
    deleteBranch: true,
  });

  assert.equal(result.removed, true);
  assert.equal(result.branch, "dsh/feat/remove-child");
  assert.equal(result.branchDeleted, true);
  await assert.rejects(() => stat(child.path), /ENOENT/);
});

test("removeGitWorktree rejects paths outside the worktrees directory", async (t) => {
  const repo = await makeTempRepo(t);
  await assert.rejects(
    () => removeGitWorktree({ root: repo, path: join(repo, "outside") }),
    /escapes/,
  );
});

test("removeGitWorktree returns removed=false for an unknown path inside the fence", async (t) => {
  const repo = await makeTempRepo(t);
  const missing = join(repo, ".dsh/worktrees/never-created");
  const result = await removeGitWorktree({ root: repo, path: missing });

  assert.equal(result.removed, false);
  assert.equal(result.branch, null);
  assert.equal(result.branchDeleted, false);
  assert.equal(result.branchDeleteRefused, false);
});
