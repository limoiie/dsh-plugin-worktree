import type { Context } from "@deepseek-ai/cordis";
import type { TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";

export interface WorktreeCreateResult {
  path: string;
  branch: string;
  repoRoot: string;
}

export interface WorktreeRemoveResult {
  removed: boolean;
  branch: string | null;
  branchDeleted: boolean;
  branchDeleteRefused: boolean;
}

export interface WorktreeListEntry {
  path: string;
  branch: string | null;
  main: boolean;
  managed: boolean;
  prunable: boolean;
  name: string;
}

export interface WorktreeListResult {
  repoRoot: string;
  worktrees: WorktreeListEntry[];
}

export interface WorktreeServiceConfig {
  root?: string;
  worktreesDir?: string;
  initCommand?: string;
}

export class WorktreeService extends TypertRemoteService {
  constructor(ctx: Context, config?: WorktreeServiceConfig);
  create(name: string, root?: string, branch?: string): Promise<WorktreeCreateResult>;
  list(root?: string): Promise<WorktreeListResult>;
  remove(path: string, root?: string): Promise<WorktreeRemoveResult>;
  removeWorktree(path: string, root?: string): Promise<WorktreeRemoveResult>;
  branchExists(branch: string, root?: string): Promise<boolean>;
}

export const DEFAULT_WORKTREES_DIR: string;
export function normalizeWorktreeName(value: unknown): string;
export function runGit(args: string[], cwd: string): Promise<string>;
export function resolveRepoRoot(root: string): Promise<string>;
export function resolveMainRepoRoot(root: string): Promise<string>;
export function resolveWorktreesDir(repoRoot: string, worktreesDir?: string): string;
export function ensureGitExclude(repoRoot: string, base: string): Promise<void>;
export function branchExists(branch: string, root: string): Promise<boolean>;
export function parseWorktreePorcelain(
  porcelain: string,
  targetPath: string,
): { registered: boolean; branch: string | null };
export function parseWorktreeList(porcelain: string): Array<{
  path: string;
  head: string | null;
  branch: string | null;
  detached: boolean;
  bare: boolean;
  locked: boolean | string;
  prunable: boolean | string;
}>;
export function listGitWorktrees(options: {
  root: string;
  worktreesDir?: string;
}): Promise<WorktreeListResult>;
export function createGitWorktree(options: {
  root: string;
  worktreesDir?: string;
  name: string;
  branch?: string;
}): Promise<WorktreeCreateResult>;
export function removeGitWorktree(options: {
  root: string;
  worktreesDir?: string;
  path: string;
  deleteBranch?: boolean;
}): Promise<WorktreeRemoveResult>;

export const DEFAULT_INIT_TIMEOUT_MS: number;
export const DEFAULT_OUTPUT_LIMIT: number;

export class WorktreeInitError extends Error {
  exitCode: number | null;
  signal: string | null;
  timedOut: boolean;
  stdout: string;
  stderr: string;
}

export function runWorktreeInit(options: {
  command: string;
  worktreePath: string;
  name: string;
  branch: string;
  repoRoot: string;
  sourceRoot?: string;
  timeoutMs?: number;
  outputLimit?: number;
  env?: Record<string, string | undefined>;
}): Promise<{ stdout: string; stderr: string }>;

export default WorktreeService;
