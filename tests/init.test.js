import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";

import { WorktreeInitError, runWorktreeInit } from "../lib/init.js";
import { makeTempDir } from "./helpers.js";

function baseOptions(dir) {
  return {
    command: "true",
    worktreePath: dir,
    name: "feat/init-hook",
    branch: "dsh/feat/init-hook",
    repoRoot: "/repo/main",
    sourceRoot: "/repo/source",
  };
}

test("runWorktreeInit runs in the new worktree with DSH context variables", async (t) => {
  const dir = await makeTempDir(t);
  const command = [
    "printf '%s\\n' \"$PWD\" \"$DSH_WORKTREE_PATH\" \"$DSH_WORKTREE_NAME\" \"$DSH_WORKTREE_BRANCH\" \"$DSH_REPO_ROOT\" \"$DSH_SOURCE_ROOT\" > context.txt",
    "printf '%s' \"$EXTRA_MARKER\" > inherited.txt",
  ].join("\n");

  const result = await runWorktreeInit({
    ...baseOptions(dir),
    command,
    env: {
      ...process.env,
      EXTRA_MARKER: "from-host",
      DSH_WORKTREE_PATH: "/wrong/value/from/host",
    },
  });

  const lines = (await readFile(join(dir, "context.txt"), "utf8")).trimEnd().split("\n");
  assert.deepEqual(lines, [
    dir,
    dir,
    "feat/init-hook",
    "dsh/feat/init-hook",
    "/repo/main",
    "/repo/source",
  ]);
  assert.equal(await readFile(join(dir, "inherited.txt"), "utf8"), "from-host");
  assert.equal(typeof result.stdout, "string");
  assert.equal(typeof result.stderr, "string");
});

test("runWorktreeInit resolves only after the command finishes", async (t) => {
  const dir = await makeTempDir(t);

  await runWorktreeInit({
    ...baseOptions(dir),
    command: "sleep 0.2; printf done > finished.txt",
  });

  assert.equal(await readFile(join(dir, "finished.txt"), "utf8"), "done");
});

test("runWorktreeInit uses a login bash shell", async (t) => {
  const dir = await makeTempDir(t);

  await runWorktreeInit({
    ...baseOptions(dir),
    command: "shopt -q login_shell && printf login > shell.txt",
  });

  assert.equal(await readFile(join(dir, "shell.txt"), "utf8"), "login");
});

test("runWorktreeInit reports non-zero exits with status and both output tails", async (t) => {
  const dir = await makeTempDir(t);

  await assert.rejects(
    () => runWorktreeInit({
      ...baseOptions(dir),
      command: "echo 'install stdout'; echo 'install stderr' >&2; exit 7",
    }),
    (error) => {
      assert.ok(error instanceof WorktreeInitError);
      assert.equal(error.exitCode, 7);
      assert.equal(error.signal, null);
      assert.equal(error.timedOut, false);
      assert.match(error.message, /exit code 7/);
      assert.match(error.message, /install stdout/);
      assert.match(error.message, /install stderr/);
      assert.match(error.stdout, /install stdout/);
      assert.match(error.stderr, /install stderr/);
      return true;
    },
  );
});

test("runWorktreeInit bounds captured output to the tail", async (t) => {
  const dir = await makeTempDir(t);
  const command = [
    "printf 'OUTBEGIN'; printf 'x%.0s' {1..200}; printf 'OUTEND'",
    "printf 'ERRBEGIN' >&2; printf 'y%.0s' {1..200} >&2; printf 'ERREND' >&2",
    "exit 2",
  ].join("\n");

  await assert.rejects(
    () => runWorktreeInit({ ...baseOptions(dir), command, outputLimit: 64 }),
    (error) => {
      assert.ok(error instanceof WorktreeInitError);
      assert.equal(error.exitCode, 2);
      assert.ok(error.stdout.endsWith("OUTEND"));
      assert.ok(!error.stdout.includes("OUTBEGIN"));
      assert.ok(error.stdout.length <= 64);
      assert.ok(error.stderr.endsWith("ERREND"));
      assert.ok(!error.stderr.includes("ERRBEGIN"));
      assert.ok(error.stderr.length <= 64);
      return true;
    },
  );
});

test("runWorktreeInit times out a long-running command", async (t) => {
  const dir = await makeTempDir(t);
  const started = Date.now();

  await assert.rejects(
    () => runWorktreeInit({
      ...baseOptions(dir),
      command: "echo before-timeout; sleep 5",
      timeoutMs: 150,
    }),
    (error) => {
      assert.ok(error instanceof WorktreeInitError);
      assert.equal(error.timedOut, true);
      assert.match(error.message, /timed out after 150ms/);
      assert.match(error.message, /before-timeout/);
      return true;
    },
  );

  assert.ok(Date.now() - started < 3_000);
});

test("runWorktreeInit rejects an empty command", async (t) => {
  const dir = await makeTempDir(t);

  await assert.rejects(
    () => runWorktreeInit({ ...baseOptions(dir), command: "   " }),
    /non-empty string/,
  );
});
