import type { Context } from "@deepseek-ai/cordis";

export const inject: string[];
export function apply(ctx: Context): void;

export const __test: {
  pathBasename(path: string): string;
  worktreePathInfo(
    path: string,
  ): { rootPath: string; name: string } | null;
  isWorktreePath(path: string): boolean;
  samePath(left: unknown, right: unknown): boolean;
  findWorkspaceByPath<T extends { path?: string }>(
    workspaces: T[] | unknown,
    path: unknown,
  ): T | undefined;
  worktreeMenuState(input: {
    workspacePath?: string;
    rootPath?: string;
    probe: {
      root: string;
      repoRoot?: string;
      worktrees: Array<{
        path: string;
        name?: string;
        main?: boolean;
        prunable?: boolean;
        bare?: boolean;
      }>;
    } | null;
    workspaces: any[];
    mainLabel: string;
  }): {
    repoRoot: string | undefined;
    probed: boolean;
    items: Array<{
      id: string;
      path: string;
      label: string;
      main: boolean;
      workspaceId: string | undefined;
    }>;
  };
  currentSessionIdOf(sessions?: {
    current?: string;
    byId?: Record<string, { retainedBy?: { mainView?: number } }>;
  }): string | undefined;
  decorateWorkspaceSnapshot<T extends { items: any[] }>(source: T): T;
};
