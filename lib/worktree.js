/**
 * Pure git-worktree helpers for dsh-plugin-worktree.
 *
 * This module deliberately keeps dsh/Cordis imports out so the mechanics can be
 * unit-tested against a real git repository without booting a Cordis tree.
 */
import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { isAbsolute, join, relative, resolve } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/** Default directory under the repository root that holds worktrees. */
export const DEFAULT_WORKTREES_DIR = ".dsh/worktrees";

/** Worktree name grammar: relative, slash-separated, one or more safe segments. */
const WORKTREE_NAME_PATTERN = /^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/;

/** Upper bound for the full name (mirrors Claude Code's worktree name cap). */
const WORKTREE_NAME_MAX_LENGTH = 64;

/**
 * Validate and normalize a user-supplied worktree name.
 *
 * @param {unknown} value - raw value from the RPC boundary.
 * @returns {string} trimmed, validated worktree name.
 */
export function normalizeWorktreeName(value) {
  if (typeof value !== "string") {
    throw new Error("worktree name must be a string");
  }

  const name = value.trim();
  if (name.length === 0) {
    throw new Error("worktree name must not be empty");
  }
  if (name.length > WORKTREE_NAME_MAX_LENGTH) {
    throw new Error(`worktree name must be at most ${WORKTREE_NAME_MAX_LENGTH} characters`);
  }
  if (isAbsolute(name) || name.startsWith("/") || name.startsWith("\\")) {
    throw new Error("worktree name must be a relative path, not an absolute path");
  }
  if (!WORKTREE_NAME_PATTERN.test(name)) {
    throw new Error(
      "worktree name may only contain letters, digits, dots, underscores, dashes, and / as a separator",
    );
  }

  const segments = name.split("/");
  if (segments.some((segment) => segment === "." || segment === ".." || segment === "")) {
    throw new Error("worktree name must not contain '.', '..', or empty path segments");
  }

  return name;
}

/**
 * Run a git command and return trimmed stdout.
 *
 * @param {string[]} args - git argv (without the leading `git`).
 * @param {string} cwd - working directory for the command.
 * @returns {Promise<string>} trimmed stdout.
 */
export async function runGit(args, cwd) {
  try {
    const { stdout } = await execFileAsync("git", args, {
      cwd,
      encoding: "utf8",
      timeout: 30_000,
      maxBuffer: 1024 * 1024,
    });
    return stdout.trim();
  } catch (error) {
    const detail = error?.stderr?.trim() || error?.message || String(error);
    throw new Error(`git ${args.join(" ")} failed: ${detail}`);
  }
}

/**
 * Resolve the repository top-level for `root`.
 *
 * @param {string} root - directory to start the git lookup from.
 * @returns {Promise<string>} absolute repository top-level path.
 */
export async function resolveRepoRoot(root) {
  const repoRoot = await runGit(["rev-parse", "--show-toplevel"], root);
  if (!isAbsolute(repoRoot)) {
    throw new Error(`git rev-parse --show-toplevel returned a non-absolute path: ${repoRoot}`);
  }
  return repoRoot;
}

/**
 * Resolve the main working tree of the repository that contains `root`.
 *
 * `git rev-parse --show-toplevel` returns the linked checkout when called
 * inside a worktree, so it cannot name the repository's flat worktree pool.
 * `git worktree list --porcelain` lists the main working tree first; that
 * path is the root project every linked worktree belongs to.
 *
 * @param {string} root - directory to start the git lookup from.
 * @returns {Promise<string>} absolute path of the main working tree.
 */
export async function resolveMainRepoRoot(root) {
  const porcelain = await runGit(["worktree", "list", "--porcelain"], root);
  const main = parseWorktreeList(porcelain)[0];
  if (main === undefined) {
    throw new Error("git worktree list returned no worktrees");
  }
  return main.path;
}

/**
 * Resolve the configured worktrees directory to an absolute path.
 *
 * @param {string} repoRoot - repository top-level directory.
 * @param {string | undefined} worktreesDir - configured worktrees directory.
 * @returns {string} absolute worktrees base directory.
 */
export function resolveWorktreesDir(repoRoot, worktreesDir) {
  if (worktreesDir === undefined) {
    return resolve(repoRoot, DEFAULT_WORKTREES_DIR);
  }
  return isAbsolute(worktreesDir) ? worktreesDir : resolve(repoRoot, worktreesDir);
}

/**
 * Whether `candidate` is strictly inside `base`.
 *
 * @param {string} base - expected parent directory.
 * @param {string} candidate - path to verify.
 * @returns {boolean} true when the relative path stays under `base`.
 */
function isInside(base, candidate) {
  const relativePath = relative(base, candidate);
  return relativePath !== "" && !relativePath.startsWith("..") && !isAbsolute(relativePath);
}

/**
 * Assert that `candidate` is strictly inside `base`.
 *
 * @param {string} base - expected parent directory.
 * @param {string} candidate - path to verify.
 * @param {string} subject - label used in the error message.
 * @returns {void}
 */
function assertInside(base, candidate, subject) {
  if (!isInside(base, candidate)) {
    throw new Error(`${subject} ${candidate} escapes ${base}`);
  }
}

/**
 * Add the configured worktree directory to `.git/info/exclude` when it lives
 * inside the repository, so the main checkout does not report each worktree as
 * an untracked directory.
 *
 * Best effort only: a repository that cannot update the exclude file still gets
 * its worktree.
 *
 * @param {string} repoRoot - repository top-level directory.
 * @param {string} base - absolute worktrees base directory.
 * @returns {Promise<void>}
 */
export async function ensureGitExclude(repoRoot, base) {
  const inside = relative(repoRoot, base);
  if (inside === "" || inside.startsWith("..") || isAbsolute(inside)) return;

  const pattern = `/${inside.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "")}/`;
  const excludePath = join(repoRoot, ".git", "info", "exclude");
  try {
    const current = await readFile(excludePath, "utf8");
    if (current.split(/\r?\n/).some((line) => line.trim() === pattern)) return;
    await writeFile(excludePath, `${current.replace(/\r?\n$/, "")}\n${pattern}\n`, "utf8");
  } catch {
    // Best effort only; the worktree itself is still created by git.
  }
}

/**
 * Check whether a git branch already exists in the repository.
 *
 * @param {string} branch - branch name to check, e.g. `dsh/feat/okta-sso`.
 * @param {string} root - directory to locate the git repository from.
 * @returns {Promise<boolean>} true when the branch exists.
 */
export async function branchExists(branch, root) {
  if (typeof branch !== "string" || branch.trim() === "") return false;
  try {
    await runGit(["show-ref", "--verify", "--quiet", `refs/heads/${branch.trim()}`], root);
    return true;
  } catch {
    return false;
  }
}

/**
 * Parse `git worktree list --porcelain` into one record per worktree.
 *
 * Git lists the main working tree first, then each linked worktree. Records
 * carry the raw facts the list endpoint needs: the checkout path, its branch
 * (null when detached), and the flags that decide whether the checkout is
 * usable (`bare`, `prunable`, `locked`).
 *
 * @param {string} porcelain - raw porcelain output.
 * @returns {Array<{
 *   path: string,
 *   head: string | null,
 *   branch: string | null,
 *   detached: boolean,
 *   bare: boolean,
 *   locked: boolean | string,
 *   prunable: boolean | string
 * }>} parsed worktrees, in git's order.
 */
export function parseWorktreeList(porcelain) {
  const entries = [];
  let current = null;

  const finishBlock = () => {
    if (current !== null) entries.push(current);
    current = null;
  };

  for (const rawLine of porcelain.split("\n")) {
    const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
    if (line === "") {
      finishBlock();
    } else if (line.startsWith("worktree ")) {
      finishBlock();
      current = {
        path: line.slice("worktree ".length),
        head: null,
        branch: null,
        detached: false,
        bare: false,
        locked: null,
        prunable: null,
      };
    } else if (current === null) {
      continue;
    } else if (line.startsWith("HEAD ")) {
      current.head = line.slice("HEAD ".length);
    } else if (line.startsWith("branch ")) {
      const ref = line.slice("branch ".length);
      current.branch = ref.startsWith("refs/heads/") ? ref.slice("refs/heads/".length) : ref;
    } else if (line === "detached") {
      current.detached = true;
    } else if (line === "bare") {
      current.bare = true;
    } else if (line === "locked" || line.startsWith("locked ")) {
      current.locked = line === "locked" ? true : line.slice("locked ".length);
    } else if (line === "prunable" || line.startsWith("prunable ")) {
      current.prunable = line === "prunable" ? true : line.slice("prunable ".length);
    }
  }
  finishBlock();

  return entries;
}

/**
 * Parse `git worktree list --porcelain` output and return the branch attached
 * to the requested worktree path, if any.
 *
 * @param {string} porcelain - raw porcelain output.
 * @param {string} targetPath - absolute worktree path to look for.
 * @returns {{ registered: boolean, branch: string | null }} parsed result.
 */
export function parseWorktreePorcelain(porcelain, targetPath) {
  const entry = parseWorktreeList(porcelain).find((worktree) => worktree.path === targetPath);
  return { registered: entry !== undefined, branch: entry?.branch ?? null };
}

/**
 * List every git worktree of the repository that contains `root`.
 *
 * The host reports git's own inventory instead of trusting dsh Workspace
 * registrations: a worktree created by `git worktree add`, by another dsh
 * session, or by the built-in agent worktree tool is a real checkout even when
 * no Workspace points at it yet. The browser half turns these entries into
 * picker rows and registers a Workspace only when the user selects one.
 *
 * `repoRoot` is the **main** working tree (the first porcelain entry), not
 * `git rev-parse --show-toplevel`: from inside a linked worktree the latter
 * returns the linked checkout, while relative `worktreesDir` values must
 * resolve against the repository the worktrees belong to.
 *
 * @param {object} options - options bag.
 * @param {string} options.root - any directory inside the repository.
 * @param {string} [options.worktreesDir] - this plugin's worktree root, used to name managed checkouts.
 * @returns {Promise<{
 *   repoRoot: string,
 *   worktrees: Array<{ path: string, branch: string | null, main: boolean, managed: boolean, prunable: boolean, name: string }>
 * }>} repository root and its worktrees, main checkout first.
 */
export async function listGitWorktrees(options) {
  const porcelain = await runGit(["worktree", "list", "--porcelain"], options.root);
  const parsed = parseWorktreeList(porcelain);
  if (parsed.length === 0) {
    throw new Error("git worktree list returned no worktrees");
  }

  const repoRoot = parsed[0].path;
  const base = resolveWorktreesDir(repoRoot, options.worktreesDir);
  const worktrees = [];

  parsed.forEach((entry, index) => {
    if (entry.bare) return;
    const managed = isInside(base, entry.path);
    const relativeName = managed
      ? relative(base, entry.path).split(/[\\/]+/).join("/")
      : "";
    worktrees.push({
      path: entry.path,
      branch: entry.branch,
      main: index === 0,
      managed,
      prunable: entry.prunable !== null,
      name: relativeName !== ""
        ? relativeName
        : entry.branch ?? entry.path.split(/[\\/]+/).pop() ?? entry.path,
    });
  });

  return { repoRoot, worktrees };
}

/**
 * Remove a worktree previously created under the configured worktrees
 * directory.
 *
 * When `deleteBranch` is true, the branch recorded by
 * `git worktree list --porcelain` for that path is safely deleted with
 * `git branch -d` after the worktree itself is removed. If the branch has
 * unmerged commits, git refuses and the branch is kept (`branchDeleteRefused`
 * is true).
 *
 * The safety fence is the root project's flat pool, so `root` may be the main
 * working tree or any linked worktree.
 *
 * @param {object} options - options bag.
 * @param {string} options.root - directory to locate the git repository from.
 * @param {string} [options.worktreesDir] - worktree root used for the safety fence.
 * @param {string} options.path - absolute worktree path to remove.
 * @param {boolean} [options.deleteBranch=true] - whether to also delete the worktree's branch.
 * @returns {Promise<{removed: boolean, branch: string | null, branchDeleted: boolean, branchDeleteRefused: boolean}>}
 */
export async function removeGitWorktree(options) {
  if (typeof options.path !== "string" || !isAbsolute(options.path)) {
    throw new Error("worktree path must be an absolute path");
  }

  const repoRoot = await resolveMainRepoRoot(options.root);
  const base = resolveWorktreesDir(repoRoot, options.worktreesDir);
  assertInside(base, options.path, "worktree path");

  const porcelain = await runGit(["worktree", "list", "--porcelain"], repoRoot);
  const { registered, branch } = parseWorktreePorcelain(porcelain, options.path);

  if (registered) {
    await runGit(["worktree", "remove", "--force", options.path], repoRoot);
  }

  let branchDeleted = false;
  let branchDeleteRefused = false;
  if (options.deleteBranch !== false && branch !== null) {
    try {
      await runGit(["branch", "-d", branch], repoRoot);
      branchDeleted = true;
    } catch {
      branchDeleted = false;
      branchDeleteRefused = true;
    }
  }

  return { removed: registered, branch, branchDeleted, branchDeleteRefused };
}

/**
 * Create a git worktree for a new dsh session.
 *
 * All worktrees are siblings in the **root project's** pool:
 * `<mainRepoRoot>/<worktreesDir>/<name>`. Creating one from a linked worktree
 * does not nest it under that worktree. The new branch is the only thing
 * inherited from the source checkout: it starts at `root`'s HEAD (the selected
 * main checkout or worktree), while the branch name defaults to `dsh/<name>`.
 * If `worktreesDir` is absolute it is used as-is; otherwise it resolves
 * relative to the main repository root.
 *
 * @param {object} options - options bag.
 * @param {string} options.root - selected checkout (main or linked worktree) whose HEAD seeds the branch.
 * @param {string} [options.worktreesDir] - directory under which worktrees live.
 * @param {string} options.name - user-supplied worktree name.
 * @param {string} [options.branch] - custom branch name; defaults to `dsh/<name>`.
 * @returns {Promise<{path: string, branch: string, repoRoot: string}>} new checkout, branch, and main repository root.
 */
export async function createGitWorktree(options) {
  const name = normalizeWorktreeName(options.name);
  // Two roots: the source checkout supplies HEAD, while the main working tree
  // owns the single flat worktree pool shared by every linked checkout.
  const sourceRoot = await resolveRepoRoot(options.root);
  const repoRoot = await resolveMainRepoRoot(options.root);
  const base = resolveWorktreesDir(repoRoot, options.worktreesDir);
  const path = resolve(base, name);

  // Safety rail: the validated name is relative and has no `..`, so the
  // resolved path must stay under the configured worktrees directory.
  assertInside(base, path, "worktree path");

  const branch = options.branch?.trim() || `dsh/${name}`;
  if (await branchExists(branch, repoRoot)) {
    throw new Error(`Branch "${branch}" already exists`);
  }

  const revision = await runGit(["rev-parse", "--verify", "HEAD"], sourceRoot);
  await ensureGitExclude(repoRoot, base);
  await runGit(["worktree", "add", "-b", branch, path, revision], repoRoot);

  return { path, branch, repoRoot };
}
