/**
 * Optional worktree initialization hook for dsh-plugin-worktree.
 *
 * The service calls `runWorktreeInit()` after `git worktree add` succeeds and
 * before `worktree/create` returns. This module deliberately keeps dsh/Cordis
 * imports out so the hook contract can be unit-tested with ordinary processes.
 */
import { spawn } from "node:child_process";

/** Default lifetime of one initialization command: 30 minutes. */
export const DEFAULT_INIT_TIMEOUT_MS = 30 * 60 * 1000;

/** Bytes kept per stream (`stdout` / `stderr`); older output is dropped. */
export const DEFAULT_OUTPUT_LIMIT = 8 * 1024;

/** Grace period between SIGTERM and SIGKILL when an init command times out. */
const KILL_GRACE_MS = 5_000;

/**
 * Error raised when an initialization command cannot start, exits non-zero,
 * is terminated by a signal, or exceeds its timeout.
 */
export class WorktreeInitError extends Error {
  /**
   * @param {string} message - human-readable failure summary.
   * @param {object} [details] - diagnostic fields.
   * @param {number | null} [details.exitCode] - process exit code, or null.
   * @param {string | null} [details.signal] - terminating signal, or null.
   * @param {boolean} [details.timedOut] - whether the timeout fired.
   * @param {string} [details.stdout] - captured stdout tail.
   * @param {string} [details.stderr] - captured stderr tail.
   */
  constructor(message, details = {}) {
    super(message);
    this.name = "WorktreeInitError";
    this.exitCode = details.exitCode ?? null;
    this.signal = details.signal ?? null;
    this.timedOut = details.timedOut ?? false;
    this.stdout = details.stdout ?? "";
    this.stderr = details.stderr ?? "";
  }
}

/**
 * Capture a bounded tail of one output stream.
 *
 * @param {number} limit - maximum bytes to keep.
 * @returns {{ append: (chunk: Buffer | string) => void, text: () => string }} capture.
 */
function createOutputCapture(limit) {
  const chunks = [];
  let size = 0;

  return {
    append(chunk) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
      if (buffer.length === 0) return;
      chunks.push(buffer);
      size += buffer.length;
      while (size > limit && chunks.length > 0) {
        const overflow = size - limit;
        const first = chunks[0];
        if (first.length <= overflow) {
          chunks.shift();
          size -= first.length;
        } else {
          chunks[0] = first.subarray(overflow);
          size -= overflow;
        }
      }
    },
    text() {
      return Buffer.concat(chunks).toString("utf8");
    },
  };
}

/**
 * Signal the child's process group (POSIX) so grandchildren from the login
 * shell are stopped too, falling back to the direct child.
 *
 * @param {import("node:child_process").ChildProcess} child - spawned shell.
 * @param {NodeJS.Signals} signal - signal to send.
 * @returns {void}
 */
function signalChild(child, signal) {
  if (child.pid === undefined) return;
  if (process.platform !== "win32") {
    try {
      process.kill(-child.pid, signal);
      return;
    } catch {
      // The process group may already be gone; fall back to the direct child.
    }
  }
  try {
    child.kill(signal);
  } catch {
    // The child already exited; nothing left to signal.
  }
}

/**
 * Format the failure message shown through the RPC error.
 *
 * @param {object} details - failure facts.
 * @returns {string} multi-line error message with status and output tails.
 */
function formatFailureMessage(details) {
  const { timedOut, timeoutMs, exitCode, signal, command, worktreePath, stdout, stderr } = details;

  let status;
  if (timedOut) {
    status = `Worktree initialization command timed out after ${timeoutMs}ms`;
  } else if (exitCode !== null) {
    status = `Worktree initialization command failed with exit code ${exitCode}`;
  } else if (signal !== null) {
    status = `Worktree initialization command was terminated by signal ${signal}`;
  } else {
    status = "Worktree initialization command failed";
  }

  const lines = [status, `Worktree: ${worktreePath}`, `Command: ${command}`];
  const stdoutTail = stdout.trimEnd();
  const stderrTail = stderr.trimEnd();
  if (stdoutTail !== "") lines.push(`stdout:\n${stdoutTail}`);
  if (stderrTail !== "") lines.push(`stderr:\n${stderrTail}`);
  return lines.join("\n");
}

/**
 * Run the configured worktree initialization command.
 *
 * The command runs through a login shell (`bash -lc <command>`) with the new
 * worktree as its cwd, so the user's interactive toolchain (mise, direnv, ...)
 * is on PATH. The child inherits `env` (default `process.env`) and receives:
 *
 * - `DSH_WORKTREE_PATH` — new checkout path (also the cwd).
 * - `DSH_WORKTREE_NAME` — normalized worktree name.
 * - `DSH_WORKTREE_BRANCH` — final branch name.
 * - `DSH_REPO_ROOT` — main working tree.
 * - `DSH_SOURCE_ROOT` — selected checkout whose HEAD seeded the branch.
 *
 * A non-zero exit, signal, timeout, or spawn failure rejects with
 * `WorktreeInitError` that carries the status and a bounded output tail. The
 * runner never removes the checkout; the caller decides what is left behind.
 *
 * @param {object} options - init hook invocation.
 * @param {string} options.command - command string passed to the login shell.
 * @param {string} options.worktreePath - new checkout path, used as cwd.
 * @param {string} options.name - normalized worktree name.
 * @param {string} options.branch - final branch name.
 * @param {string} options.repoRoot - main working tree path.
 * @param {string} [options.sourceRoot] - selected checkout whose HEAD seeded the branch.
 * @param {number} [options.timeoutMs] - timeout; defaults to 30 minutes.
 * @param {number} [options.outputLimit] - bytes kept per stream.
 * @param {Record<string, string | undefined>} [options.env] - base environment; defaults to `process.env`.
 * @returns {Promise<{ stdout: string, stderr: string }>} captured output tails once the command succeeds.
 */
export async function runWorktreeInit(options) {
  const {
    command,
    worktreePath,
    name,
    branch,
    repoRoot,
    sourceRoot = repoRoot,
    timeoutMs = DEFAULT_INIT_TIMEOUT_MS,
    outputLimit = DEFAULT_OUTPUT_LIMIT,
    env = process.env,
  } = options;

  if (typeof command !== "string" || command.trim() === "") {
    throw new TypeError("initCommand must be a non-empty string");
  }
  if (typeof worktreePath !== "string" || worktreePath === "") {
    throw new TypeError("worktreePath must be a non-empty string");
  }
  if (typeof outputLimit !== "number" || !(outputLimit > 0)) {
    throw new RangeError("outputLimit must be a positive number of bytes");
  }

  const childEnv = {
    ...env,
    DSH_WORKTREE_PATH: worktreePath,
    DSH_WORKTREE_NAME: name,
    DSH_WORKTREE_BRANCH: branch,
    DSH_REPO_ROOT: repoRoot,
    DSH_SOURCE_ROOT: sourceRoot,
  };

  return await new Promise((resolve, reject) => {
    const stdout = createOutputCapture(outputLimit);
    const stderr = createOutputCapture(outputLimit);
    let settled = false;
    let timedOut = false;
    let exitCode = null;
    let signal = null;
    let timeoutTimer = null;
    let killTimer = null;

    const clearTimers = () => {
      if (timeoutTimer !== null) clearTimeout(timeoutTimer);
      if (killTimer !== null) clearTimeout(killTimer);
      timeoutTimer = null;
      killTimer = null;
    };

    const child = spawn("bash", ["-lc", command], {
      cwd: worktreePath,
      env: childEnv,
      stdio: ["ignore", "pipe", "pipe"],
      detached: process.platform !== "win32",
    });

    child.stdout?.on("data", (chunk) => stdout.append(chunk));
    child.stderr?.on("data", (chunk) => stderr.append(chunk));

    child.on("error", (error) => {
      if (settled) return;
      settled = true;
      clearTimers();
      reject(new WorktreeInitError(
        `Could not start worktree initialization command: ${error.message}`,
        { stdout: stdout.text(), stderr: stderr.text() },
      ));
    });

    child.on("close", (code, termSignal) => {
      if (settled) return;
      exitCode = code;
      signal = termSignal;
      clearTimers();
      const stdoutTail = stdout.text();
      const stderrTail = stderr.text();
      const details = {
        exitCode,
        signal,
        timedOut,
        stdout: stdoutTail,
        stderr: stderrTail,
      };
      if (timedOut || code !== 0 || termSignal !== null) {
        settled = true;
        reject(new WorktreeInitError(
          formatFailureMessage({
            timedOut,
            timeoutMs,
            exitCode,
            signal,
            command,
            worktreePath,
            stdout: stdoutTail,
            stderr: stderrTail,
          }),
          details,
        ));
        return;
      }
      settled = true;
      resolve({ stdout: stdoutTail, stderr: stderrTail });
    });

    if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
      timeoutTimer = setTimeout(() => {
        if (settled) return;
        timedOut = true;
        signalChild(child, "SIGTERM");
        killTimer = setTimeout(() => {
          if (!settled) signalChild(child, "SIGKILL");
        }, KILL_GRACE_MS);
      }, timeoutMs);
    }
  });
}
