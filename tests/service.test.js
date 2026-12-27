import assert from "node:assert/strict";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import test from "node:test";

import { remoteMethods } from "@deepseek-ai/dsh-typert-protocol";
import WorktreeService from "../lib/index.js";
import { branchExists, createGitWorktree } from "../lib/worktree.js";
import { makeTempDir, makeTempRepo } from "./helpers.js";

function makeService(repo, config = {}) {
  const ctx = {
    reflect: {
      provide() {},
    },
  };
  return new WorktreeService(ctx, { root: repo, ...config });
}

test("WorktreeService registers all remote methods", async (t) => {
  const repo = await makeTempRepo(t);
  const service = makeService(repo);
  const methods = remoteMethods(service).map((entry) => entry.method).sort();

  assert.deepEqual(methods, ["branchExists", "create", "list", "remove", "removeWorktree"]);
});

test("WorktreeService.list reports every git worktree", async (t) => {
  const repo = await makeTempRepo(t);
  const service = makeService(repo);
  const created = await service.create("feat/service-list");

  const result = await service.list();

  assert.equal(result.repoRoot, repo);
  assert.deepEqual(result.worktrees.map((worktree) => worktree.path), [repo, created.path]);
  assert.equal(result.worktrees[1].name, "feat/service-list");
  assert.equal(result.worktrees[1].managed, true);
  assert.equal(result.worktrees[1].main, false);
});

test("WorktreeService.create creates a worktree", async (t) => {
  const repo = await makeTempRepo(t);
  const service = makeService(repo);

  const result = await service.create("feat/service");
  assert.equal(result.repoRoot, repo);
  assert.equal(result.branch, "dsh/feat/service");
  assert.equal(await branchExists(result.branch, repo), true);
});

test("WorktreeService.create from a worktree uses the root project pool", async (t) => {
  const repo = await makeTempRepo(t);
  const service = makeService(repo);
  const parent = await service.create("feat/service-parent");

  const child = await service.create("feat/service-child", parent.path);

  assert.equal(child.repoRoot, repo);
  assert.equal(child.path, join(repo, ".dsh/worktrees/feat/service-child"));
  assert.equal(relative(parent.path, child.path).startsWith(".."), true);
});

test("WorktreeService.create without initCommand does not spawn an init shell", async (t) => {
  const repo = await makeTempRepo(t);
  const fakeBin = await makeTempDir(t);
  const marker = join(fakeBin, "bash-was-run.txt");
  const fakeBash = join(fakeBin, "bash");
  await writeFile(fakeBash, `#!/bin/sh\nprintf ran > '${marker}'\nexit 99\n`, { mode: 0o755 });

  const originalPath = process.env.PATH;
  process.env.PATH = `${fakeBin}:${originalPath ?? ""}`;
  try {
    const service = makeService(repo);
    const result = await service.create("feat/no-init");

    assert.deepEqual(Object.keys(result).sort(), ["branch", "path", "repoRoot"]);
    assert.equal(service.initCommand, undefined);
  } finally {
    if (originalPath === undefined) delete process.env.PATH;
    else process.env.PATH = originalPath;
  }

  await assert.rejects(readFile(marker), /ENOENT/);
});

test("WorktreeService.create runs initCommand before resolving with DSH context", async (t) => {
  const repo = await makeTempRepo(t);
  const service = makeService(repo, {
    initCommand: [
      "printf '%s\\n' \"$PWD\" \"$DSH_WORKTREE_PATH\" \"$DSH_WORKTREE_NAME\" \"$DSH_WORKTREE_BRANCH\" \"$DSH_REPO_ROOT\" \"$DSH_SOURCE_ROOT\" > context.txt",
      "printf 'run\\n' >> runs.log",
    ].join("\n"),
  });

  const result = await service.create("feat/with-init", undefined, "custom/init-branch");

  const lines = (await readFile(join(result.path, "context.txt"), "utf8")).trimEnd().split("\n");
  assert.deepEqual(lines, [
    result.path,
    result.path,
    "feat/with-init",
    "custom/init-branch",
    repo,
    repo,
  ]);
  assert.equal(await readFile(join(result.path, "runs.log"), "utf8"), "run\n");
  assert.equal(result.branch, "custom/init-branch");
});

test("WorktreeService.create from a linked worktree passes the main repo and source checkout", async (t) => {
  const repo = await makeTempRepo(t);
  const parent = await createGitWorktree({ root: repo, name: "feat/init-parent" });
  const service = makeService(repo, {
    initCommand: "printf '%s\\n' \"$DSH_REPO_ROOT\" \"$DSH_SOURCE_ROOT\" > roots.txt",
  });

  const child = await service.create("feat/init-child", parent.path);

  const lines = (await readFile(join(child.path, "roots.txt"), "utf8")).trimEnd().split("\n");
  assert.deepEqual(lines, [repo, parent.path]);
  assert.equal(child.repoRoot, repo);
  assert.equal(child.path, join(repo, ".dsh/worktrees/feat/init-child"));
});

test("WorktreeService.create rejects a failed initCommand and keeps the checkout", async (t) => {
  const repo = await makeTempRepo(t);
  const service = makeService(repo, {
    initCommand: "echo 'dependency install failed' >&2; echo 'partial output'; exit 5",
  });

  await assert.rejects(
    () => service.create("feat/init-fail"),
    (error) => {
      assert.match(error.message, /exit code 5/);
      assert.match(error.message, /dependency install failed/);
      assert.match(error.message, /partial output/);
      return true;
    },
  );

  const checkout = join(repo, ".dsh/worktrees/feat/init-fail");
  await stat(checkout);
  assert.equal(await branchExists("dsh/feat/init-fail", repo), true);
});

test("the documented profile guard runs the main checkout's worktree_init.sh with positional args", async (t) => {
  const repo = await makeTempRepo(t);
  await mkdir(join(repo, "scripts"), { recursive: true });
  await writeFile(
    join(repo, "scripts", "worktree_init.sh"),
    [
      "#!/usr/bin/env bash",
      "set -euo pipefail",
      "printf '%s\\n' \"$1\" \"$2\" \"$PWD\" > \"$1/init-args.txt\"",
    ].join("\n"),
    "utf8",
  );
  const service = makeService(repo, {
    initCommand: [
      'if [ -f "$DSH_REPO_ROOT/scripts/worktree_init.sh" ]; then',
      '  bash "$DSH_REPO_ROOT/scripts/worktree_init.sh" "$DSH_WORKTREE_PATH" "$DSH_REPO_ROOT"',
      "fi",
    ].join("\n"),
  });

  const result = await service.create("feat/zed-style");

  const lines = (await readFile(join(result.path, "init-args.txt"), "utf8")).trimEnd().split("\n");
  assert.deepEqual(lines, [result.path, repo, result.path]);
});

test("the documented profile guard is a no-op when the repository has no init script", async (t) => {
  const repo = await makeTempRepo(t);
  const service = makeService(repo, {
    initCommand: [
      'if [ -f "$DSH_REPO_ROOT/scripts/worktree_init.sh" ]; then',
      '  bash "$DSH_REPO_ROOT/scripts/worktree_init.sh" "$DSH_WORKTREE_PATH" "$DSH_REPO_ROOT"',
      "fi",
    ].join("\n"),
  });

  const result = await service.create("feat/no-init-script");

  assert.equal(result.repoRoot, repo);
  await stat(result.path);
});

test("WorktreeService rejects a non-string initCommand", () => {
  assert.throws(
    () => makeService("/tmp/unused-repo", { initCommand: 42 }),
    /initCommand must be a string/,
  );
});

test("WorktreeService.branchExists checks the repository", async (t) => {
  const repo = await makeTempRepo(t);
  const service = makeService(repo);

  assert.equal(await service.branchExists("main"), true);
  assert.equal(await service.branchExists("missing"), false);
});

test("WorktreeService.remove deletes worktree and branch", async (t) => {
  const repo = await makeTempRepo(t);
  const service = makeService(repo);
  const created = await service.create("feat/service-remove");

  const result = await service.remove(created.path);
  assert.equal(result.removed, true);
  assert.equal(result.branchDeleted, true);
  assert.equal(await branchExists("dsh/feat/service-remove", repo), false);
});

test("WorktreeService.removeWorktree keeps the branch", async (t) => {
  const repo = await makeTempRepo(t);
  const service = makeService(repo);
  const created = await service.create("feat/service-keep");

  const result = await service.removeWorktree(created.path);
  assert.equal(result.removed, true);
  assert.equal(result.branchDeleted, false);
  assert.equal(await branchExists("dsh/feat/service-keep", repo), true);
});
