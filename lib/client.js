/**
 * dsh-plugin-worktree browser half.
 *
 * UI/UX integration:
 * 1. The new-session hero gets a Worktree chip right after the workspace
 *    selector. It probes the repository with `git worktree list`, lists every
 *    checkout git knows about (not just registered dsh Workspaces), and can
 *    create a new git worktree through its New worktree… action. New
 *    checkouts are flat siblings in the root project's pool, branched from the
 *    currently displayed checkout's HEAD.
 * 2. Worktree workspaces are annotated in the workspace store (`worktree`,
 *    `worktreeName`, `rootPath`, `rootWorkspaceId`, `rootWorkspaceTitle`) for
 *    the hero and the delete flow. Their titles stay native: dsh 0.2 already
 *    shows a worktree under its repository in the workspace tree, and the
 *    rename dialog requires plain-string titles.
 * 3. Deleting a worktree workspace asks whether to also remove the git
 *    worktree and its dsh branch before deleting the workspace registration.
 */
window.__ModuleLoader__.load({
  id: "dsh-plugin-worktree",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

    let react = require("react");
    let react_jsx_runtime = require("react/jsx-runtime");
    let react_dom_client = require("react-dom/client");
    let primitives = require("@deepseek-ai/dsh-client-ui-primitives");
    // The right sidebar's docking kit: the tab tree, its gestures and its chrome.
    let dockkit = require("@deepseek-ai/dsh-client-ui-dockkit/client");

    const { Fragment, jsx, jsxs } = react_jsx_runtime;
    const {
      useCallback,
      useEffect,
      useId,
      useLayoutEffect,
      useMemo,
      useRef,
      useState,
      useSyncExternalStore
    } = react;
    const { createRoot } = react_dom_client;
    const {
      Button,
      IconChevronDownOutlineRegular,
      IconCloseFillRegular,
      IconCloseOutlineRegular,
      IconFolderCloseRegular,
      IconPlusOutlineRegular,
      IconTerminalOutlineRegular,
      Input,
      Menu,
      Modal,
      Tag,
      Toast,
      Tooltip
    } = primitives;

    /** Locale namespace owned by this plugin. */
    const NS = "worktree";

    const zh = {
      "hero.chooseWorkspace": "选择工作区",
      "worktreeChip": "Worktree",
      "mainWorktree": "主工作区",
      "worktreeChip.aria": "选择或创建 git worktree",
      "worktree.new": "新建 worktree…",
      "worktree.listFailed": "无法读取 git worktree",
      "addWorkspace": "添加工作区",
      "picker.loading": "正在加载…",
      "folderError.title": "无法添加工作区",
      "cancel": "取消",
      "retry": "重试",
      "close": "关闭",
      "worktree.title": "新建 Git Worktree",
      "worktree.description": "在根仓库的 worktrees 目录（默认 .dsh/worktrees）下创建与现有 worktree 平级的 git worktree；新分支从当前检出（主检出或 worktree）的 HEAD 开始，并把新会话打开到该目录。",
      "worktree.name.label": "Worktree 名称",
      "worktree.name.placeholder": "例如 feat/okta-sso",
      "worktree.name.action": "创建 worktree",
      "worktree.name.creating": "正在创建…",
      "worktree.branch.label": "分支名称",
      "worktree.branch.exists": "该分支已存在",
      "worktree.folder.label": "或使用已有目录",
      "worktree.folder.placeholder": "输入绝对路径，例如 /Users/me/repo/.dsh/worktrees/feat/okta-sso",
      "worktree.folder.action": "打开目录",
      "worktree.folder.browse": "浏览…",
      "delete.title": "删除工作区",
      "delete.worktree.description": "“{name}” 是一个 git worktree 工作区。",
      "delete.worktree.checkbox": "删除 worktree",
      "delete.branch.checkbox": "删除分支",
      "delete.workspace.action": "删除工作区",
      "delete.pending": "正在删除…",
      "delete.cancel": "取消",
      "delete.failed": "删除失败",
      "delete.toast.workspace": "工作区已删除",
      "delete.toast.worktree": "工作区和 worktree 已删除",
      "delete.toast.worktreeBranch": "工作区、worktree 和分支已删除",
      "delete.toast.worktreeBranchKept": "工作区和 worktree 已删除，分支因未合并已保留",
      "panel.toggle": "Worktree 终端",
      "panel.toggleHint": "显示这个检出目录（worktree 或主工作区）下所有会话的终端",
      "panel.shortcutNoWorktree": "请先选择一个有工作目录的会话",
      "panel.title": "终端 · {worktree}",
      "panel.empty": "这个 worktree 还没有终端。",
      "panel.close": "关闭终端面板",
      "panel.split": "分屏",
      "panel.splitPaneDisabled": "窗格数量已达上限",
      "panel.splitPaneNarrow": "宽度不足，无法分屏",
      "panel.dock": "停靠",
      "panel.dropCenter": "移到此窗格",
      "panel.dropTop": "分屏到上方",
      "panel.dropRight": "分屏到右侧",
      "panel.dropBottom": "分屏到下方",
      "panel.dropLeft": "分屏到左侧",
      "panel.resize": "调整终端面板高度",
      "panel.closeTerminal": "关闭终端",
      "panel.new": "新建终端",
      "panel.shell": "选择 Shell",
      "panel.shellLoading": "正在读取 Shell…",
      "panel.shellEmpty": "没有可用的 Shell",
      "panel.loading": "正在读取终端环境…",
      "panel.creating": "正在启动…",
      "panel.connecting": "正在连接…",
      "panel.disconnected": "连接已断开。",
      "panel.reconnect": "重新连接",
      "panel.retry": "重试",
      "panel.readonly": "此页面当前只读。",
      "panel.control": "接管输入",
      "panel.closed": "终端已关闭。",
      "panel.exited": "进程已退出（{code}）",
      "panel.failed": "终端错误：{message}",
      "panel.rename": "终端名称",
      "panel.missingTerminal": "此终端已不存在，请新建终端。",
      "panel.inputFull": "输入缓冲区已满，请重新连接后重试。",
      "panel.attachmentEnded": "终端连接已结束，请重新连接。",
      "panel.invalidOutput": "终端画面传输异常，请重新连接。",
      "panel.terminalLimit": "终端数量已达上限，请关闭不用的终端后重试。已退出的终端也计入数量。",
      "panel.badge.agent": "Agent",
      "panel.badge.agentHint": "由 Agent 打开。你一输入就由你接管，交还之前 Agent 只能读取。",
      "panel.badge.sandbox": "沙箱",
      "panel.badge.readOnlyHint": "命令在 Agent 的只读沙箱里运行，包括你在这里输入的命令。",
      "panel.badge.workspaceWriteHint": "命令在 Agent 的工作区沙箱里运行，包括你在这里输入的命令。",
      "panel.handBack.action": "交还给 Agent",
      "panel.handBack.hint": "交还后 Agent 可以继续向这个终端输入；你再次输入会重新接管。",
      "panel.handBack.confirmTitle": "把终端交还给 Agent？",
      "panel.handBack.confirmBody": "终端里可能有程序正在运行。交还后，Agent 的输入会直接发给它。",
      "panel.handBack.cancel": "取消",
      "panel.handBack.close": "关闭"
    };

    const en = {
      "hero.chooseWorkspace": "Choose workspace",
      "worktreeChip": "Worktree",
      "mainWorktree": "Main",
      "worktreeChip.aria": "Select or create a git worktree",
      "worktree.new": "New worktree…",
      "worktree.listFailed": "Could not read git worktrees",
      "addWorkspace": "Add workspace",
      "picker.loading": "Loading…",
      "folderError.title": "Could not add workspace",
      "cancel": "Cancel",
      "retry": "Retry",
      "close": "Close",
      "worktree.title": "New Git Worktree",
      "worktree.description": "Create a git worktree under the root repository's worktrees directory (default .dsh/worktrees), as a sibling of every existing worktree. Its branch starts at the current checkout's HEAD (main or another worktree), and the new session opens there.",
      "worktree.name.label": "Worktree name",
      "worktree.name.placeholder": "e.g. feat/okta-sso",
      "worktree.name.action": "Create worktree",
      "worktree.name.creating": "Creating…",
      "worktree.branch.label": "Branch name",
      "worktree.branch.exists": "This branch already exists",
      "worktree.folder.label": "Or use an existing folder",
      "worktree.folder.placeholder": "Enter an absolute path, e.g. /Users/me/repo/.dsh/worktrees/feat/okta-sso",
      "worktree.folder.action": "Open folder",
      "worktree.folder.browse": "Browse…",
      "delete.title": "Delete workspace",
      "delete.worktree.description": "\"{name}\" is a git worktree workspace.",
      "delete.worktree.checkbox": "Delete worktree",
      "delete.branch.checkbox": "Delete branch",
      "delete.workspace.action": "Delete workspace",
      "delete.pending": "Deleting…",
      "delete.cancel": "Cancel",
      "delete.failed": "Delete failed",
      "delete.toast.workspace": "Workspace deleted",
      "delete.toast.worktree": "Workspace and worktree deleted",
      "delete.toast.worktreeBranch": "Workspace, worktree, and branch deleted",
      "delete.toast.worktreeBranchKept": "Workspace and worktree deleted; branch kept (unmerged)",
      "panel.toggle": "Worktree terminals",
      "panel.toggleHint": "Show the terminals of every session in this checkout (worktree or main)",
      "panel.shortcutNoWorktree": "Select a session with a working directory first",
      "panel.title": "Terminals · {worktree}",
      "panel.empty": "No terminals in this worktree yet.",
      "panel.close": "Close the terminal panel",
      "panel.split": "Split",
      "panel.splitPaneDisabled": "Pane limit reached",
      "panel.splitPaneNarrow": "Too narrow to split",
      "panel.dock": "Dock",
      "panel.dropCenter": "Move to this pane",
      "panel.dropTop": "Split up",
      "panel.dropRight": "Split right",
      "panel.dropBottom": "Split down",
      "panel.dropLeft": "Split left",
      "panel.resize": "Resize the terminal panel",
      "panel.closeTerminal": "Close terminal",
      "panel.new": "New terminal",
      "panel.shell": "Choose shell",
      "panel.shellLoading": "Loading shells…",
      "panel.shellEmpty": "No shells available",
      "panel.loading": "Reading terminal environment…",
      "panel.creating": "Starting…",
      "panel.connecting": "Connecting…",
      "panel.disconnected": "Disconnected.",
      "panel.reconnect": "Reconnect",
      "panel.retry": "Retry",
      "panel.readonly": "This view is read-only.",
      "panel.control": "Take control",
      "panel.closed": "Terminal closed.",
      "panel.exited": "Process exited ({code})",
      "panel.failed": "Terminal error: {message}",
      "panel.rename": "Terminal name",
      "panel.missingTerminal": "This terminal no longer exists. Open a new terminal.",
      "panel.inputFull": "The input buffer is full. Reconnect and try again.",
      "panel.attachmentEnded": "The terminal connection ended. Reconnect to continue.",
      "panel.invalidOutput": "The terminal screen could not be received. Reconnect to recover it.",
      "panel.terminalLimit": "The terminal limit has been reached. Close unused terminals and try again. Exited terminals also count toward the limit.",
      "panel.badge.agent": "Agent",
      "panel.badge.agentHint": "Opened by the agent. Typing here takes over; the agent can then only read it until you hand it back.",
      "panel.badge.sandbox": "Sandbox",
      "panel.badge.readOnlyHint": "Commands run in the agent's read-only sandbox, including commands you type here.",
      "panel.badge.workspaceWriteHint": "Commands run in the agent's workspace sandbox, including commands you type here.",
      "panel.handBack.action": "Hand back to agent",
      "panel.handBack.hint": "The agent can type into this terminal again; typing here takes over once more.",
      "panel.handBack.confirmTitle": "Hand this terminal back to the agent?",
      "panel.handBack.confirmBody": "A program may be running in this terminal. After you hand it back, the agent's input goes straight to that program.",
      "panel.handBack.cancel": "Cancel",
      "panel.handBack.close": "Close"
    };

    /** Last path segment, without a trailing separator. */
    function pathBasename(path) {
      if (typeof path !== "string") return path;
      return path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? path;
    }

    /** Split a worktree path into `{ rootPath, name }`, or null when it is not a worktree path. */
    function worktreePathInfo(path) {
      if (typeof path !== "string") return null;
      const normalized = path.replace(/\\/g, "/");
      const marker = "/.dsh/worktrees/";
      const index = normalized.indexOf(marker);
      if (index === -1) return null;
      const rootPath = normalized.slice(0, index);
      const name = normalized.slice(index + marker.length);
      if (rootPath === "" || name === "") return null;
      return { rootPath, name };
    }

    /** Whether a workspace path points inside the dsh worktrees directory. */
    function isWorktreePath(path) {
      return worktreePathInfo(path) !== null;
    }

    /** Prefix for a worktree row that has no dsh Workspace registered yet. */
    const WORKTREE_ITEM_PREFIX = "::worktree:";

    /**
     * Normalize a filesystem path for comparison.
     *
     * Git reports forward-slash paths and the workspace store keeps whatever
     * the directory picker returned, so compare separators and ignore trailing
     * separators. This is textual only: symlinked spellings of the same
     * directory stay distinct, which is why opening a probed worktree goes
     * through the idempotent `workspaces.create` instead of requiring a match.
     *
     * @param {unknown} path - path to normalize.
     * @returns {unknown} normalized path, or the input when it is not a string.
     */
    function normalizeFilePath(path) {
      if (typeof path !== "string") return path;
      const normalized = path.replace(/\\/g, "/");
      return normalized.length > 1 ? normalized.replace(/\/+$/, "") : normalized;
    }

    /**
     * Whether two paths refer to the same directory as written.
     *
     * @param {unknown} left - first path.
     * @param {unknown} right - second path.
     * @returns {boolean} true when the normalized paths match.
     */
    function samePath(left, right) {
      if (typeof left !== "string" || typeof right !== "string") return false;
      const a = normalizeFilePath(left);
      const b = normalizeFilePath(right);
      if (a === b) return true;
      // Windows paths are case-insensitive.
      const windowsPath = /^[A-Za-z]:\//;
      return windowsPath.test(a) && windowsPath.test(b) && a.toLowerCase() === b.toLowerCase();
    }

    /**
     * Find the dsh Workspace registered at `path`, if any.
     *
     * @param {Array<object>} workspaces - decorated workspace rows.
     * @param {unknown} path - checkout path from git.
     * @returns {object | undefined} the matching workspace.
     */
    function findWorkspaceByPath(workspaces, path) {
      if (!Array.isArray(workspaces)) return undefined;
      return workspaces.find((workspace) => samePath(workspace?.path, path));
    }

    /**
     * Build the Worktree menu model for the repository that contains
     * `workspacePath`.
     *
     * Probed git worktrees are authoritative: a checkout created by
     * `git worktree add`, by another dsh session, or by the built-in agent
     * worktree tool belongs in this selector even when no dsh Workspace points
     * at it. Rows for checkouts without a Workspace carry a path-derived id;
     * the pick handler registers the Workspace before selecting it.
     *
     * When no usable probe is available (first paint, a directory that is not a
     * git repository, or a failed RPC), the model falls back to the registered
     * Workspaces under this plugin's worktrees directory so the menu keeps
     * working on hosts that cannot answer `worktree/list`.
     *
     * @param {object} input - model inputs.
     * @param {string | undefined} input.workspacePath - directory of the currently displayed workspace.
     * @param {string | undefined} input.rootPath - main repository root known from dsh workspace metadata.
     * @param {object | null} input.probe - `worktree/list` payload plus the requested `root`.
     * @param {Array<object>} input.workspaces - decorated workspace rows.
     * @param {string} input.mainLabel - localized label for the main checkout.
     * @returns {{ repoRoot: string | undefined, probed: boolean, items: Array<{id: string, path: string, label: string, main: boolean, workspaceId: string | undefined}> }}
     */
    function worktreeMenuState(input) {
      const { workspacePath, rootPath, probe, workspaces, mainLabel } = input;
      const list = Array.isArray(workspaces) ? workspaces : [];
      const probeMatches = probe !== null &&
        typeof probe === "object" &&
        samePath(probe.root, workspacePath) &&
        Array.isArray(probe.worktrees);

      if (probeMatches) {
        const repoRoot = typeof probe.repoRoot === "string" ? probe.repoRoot : rootPath;
        const items = [];
        for (const worktree of probe.worktrees) {
          if (worktree === null || typeof worktree !== "object") continue;
          if (typeof worktree.path !== "string" || worktree.path === "") continue;
          if (worktree.prunable === true || worktree.bare === true) continue;
          const workspace = findWorkspaceByPath(list, worktree.path);
          const main = worktree.main === true ||
            (repoRoot !== undefined && samePath(worktree.path, repoRoot));
          items.push({
            id: workspace?.workspaceId ?? `${WORKTREE_ITEM_PREFIX}${worktree.path}`,
            path: worktree.path,
            label: main
              ? mainLabel
              : typeof worktree.name === "string" && worktree.name !== ""
                ? worktree.name
                : pathBasename(worktree.path),
            main,
            workspaceId: workspace?.workspaceId
          });
        }
        return { repoRoot, probed: true, items };
      }

      const items = [];
      if (rootPath !== undefined) {
        const rootWorkspace = list.find(
          (workspace) => workspace?.worktree !== true && samePath(workspace?.path, rootPath)
        );
        if (rootWorkspace !== undefined) {
          items.push({
            id: rootWorkspace.workspaceId,
            path: rootWorkspace.path,
            label: mainLabel,
            main: true,
            workspaceId: rootWorkspace.workspaceId
          });
        }
        for (const workspace of list) {
          if (workspace?.worktree !== true) continue;
          if (!samePath(workspace.rootPath, rootPath)) continue;
          items.push({
            id: workspace.workspaceId,
            path: workspace.path,
            label: workspace.worktreeName ?? pathBasename(workspace.path),
            main: false,
            workspaceId: workspace.workspaceId
          });
        }
      }
      return { repoRoot: rootPath, probed: false, items };
    }

    /**
     * Resolve the Session the main Conversation is showing.
     *
     * dsh 0.1 exposed the selection as `current` on the Session list snapshot.
     * dsh 0.2 removed that field and instead marks the selected Session with a
     * `mainView` retain count, the same rule ui-workspace and ui-session use.
     * Reading `current` first keeps the plugin working on 0.1 hosts.
     *
     * @param {object} [sessions] - Session list snapshot (`useSessions`).
     * @returns {string | undefined} current Session id.
     */
    function currentSessionIdOf(sessions) {
      if (sessions === null || typeof sessions !== "object") return undefined;
      if (sessions.current !== undefined) return sessions.current;
      const rows = Object.values(sessions.byId ?? {});
      return rows.find((row) => (row?.retainedBy?.mainView ?? 0) > 0)?.id;
    }

    /**
     * Worktree icon from Microsoft vscode-codicons
     * (https://github.com/microsoft/vscode-codicons), used under the
     * CC BY 4.0 license.
     */
    function WorktreeIcon({ size = 16, className, style }) {
      return jsx("svg", {
        width: size,
        height: size,
        className,
        style,
        viewBox: "0 0 16 16",
        xmlns: "http://www.w3.org/2000/svg",
        fill: "none",
        "aria-hidden": true,
        children: jsx("path", {
          d: "M12.854 14.8542L14.854 12.8542C15.049 12.6592 15.049 12.3422 14.854 12.1472L12.854 10.1472C12.659 9.95223 12.342 9.95223 12.147 10.1472C11.952 10.3422 11.952 10.6592 12.147 10.8542L13.293 12.0002H8.5C8.225 12.0002 8 11.7752 8 11.5002V5.50023C8 5.22523 8.225 5.00023 8.5 5.00023H13.293L12.147 6.14623C12.049 6.24423 12.001 6.37223 12.001 6.50023C12.001 6.62823 12.05 6.75623 12.147 6.85423C12.342 7.04923 12.659 7.04923 12.854 6.85423L14.854 4.85423C15.049 4.65923 15.049 4.34223 14.854 4.14723L12.854 2.14723C12.659 1.95223 12.342 1.95223 12.147 2.14723C11.952 2.34223 11.952 2.65923 12.147 2.85423L13.293 4.00023H8.5C7.673 4.00023 7 4.67323 7 5.50023V8.00023H1.5C1.224 8.00023 1 8.22423 1 8.50023C1 8.77623 1.224 9.00023 1.5 9.00023H7V11.5002C7 12.3272 7.673 13.0002 8.5 13.0002H13.293L12.147 14.1462C12.049 14.2442 12.001 14.3722 12.001 14.5002C12.001 14.6282 12.05 14.7562 12.147 14.8542C12.342 15.0492 12.659 15.0492 12.854 14.8542Z",
          fill: "currentColor",
          stroke: "currentColor",
          strokeWidth: 0.25
        })
      });
    }

    /**
     * Directory-flow occupant: a modal that creates a git worktree and hands
     * the resulting path (or an existing typed/browsed path) back to the owner
     * through `onPicked(path)`.
     */
    function WorktreeDirectoryFlow(props) {
      const { open, busy, onPicked, onCancel, createWorktree, branchExists, pickDirectory, root, t } = props;
      const [name, setName] = useState("");
      const [branch, setBranch] = useState("");
      const [branchDirty, setBranchDirty] = useState(false);
      const [path, setPath] = useState("");
      const [error, setError] = useState(null);
      const [creating, setCreating] = useState(false);
      const [picking, setPicking] = useState(false);
      const [branchExistsWarning, setBranchExistsWarning] = useState(false);

      useEffect(() => {
        if (open) {
          setName("");
          setBranch("");
          setBranchDirty(false);
          setPath("");
          setError(null);
          setCreating(false);
          setPicking(false);
          setBranchExistsWarning(false);
        }
      }, [open]);

      const trimmedName = name.trim();
      const defaultBranch = trimmedName === "" ? "" : `dsh/${trimmedName}`;
      const branchValue = branchDirty ? branch : defaultBranch;
      const effectiveBranch = branchValue.trim() === "" ? defaultBranch : branchValue.trim();

      useEffect(() => {
        if (!open || effectiveBranch === "" || typeof branchExists !== "function") {
          setBranchExistsWarning(false);
          return;
        }
        let cancelled = false;
        const timer = setTimeout(async () => {
          try {
            const exists = await branchExists(effectiveBranch, root);
            if (!cancelled) setBranchExistsWarning(exists);
          } catch {
            if (!cancelled) setBranchExistsWarning(false);
          }
        }, 300);
        return () => {
          cancelled = true;
          clearTimeout(timer);
        };
      }, [open, effectiveBranch, root, branchExists]);

      if (!open) return null;

      const trimmedPath = path.trim();
      const adoptPath = (value) => {
        if (value === "") return;
        onPicked(value);
      };

      const browseDirectory = async () => {
        if (picking || busy) return;
        setPicking(true);
        setError(null);
        try {
          const picked = await pickDirectory();
          if (picked !== null) onPicked(picked);
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : String(cause));
        } finally {
          setPicking(false);
        }
      };

      const submitWorktree = async () => {
        if (trimmedName === "" || creating || busy || branchExistsWarning) return;
        setCreating(true);
        setError(null);
        try {
          const created = await createWorktree(trimmedName, root, effectiveBranch);
          onPicked(created.path);
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : String(cause));
          setCreating(false);
        }
      };

      return jsx(Modal, {
        open: true,
        onClose: onCancel,
        closeLabel: t("close"),
        title: t("worktree.title"),
        description: t("worktree.description"),
        children: jsxs(Fragment, {
          children: [
            jsxs("div", {
              style: { display: "flex", flexDirection: "column", gap: 8 },
              children: [
                jsx("label", {
                  style: { fontSize: 12, color: "var(--dsw-alias-label-secondary)" },
                  children: t("worktree.name.label")
                }),
                jsx(Input, {
                  value: name,
                  onChange: (event) => {
                    setName(event.target.value);
                    setBranchExistsWarning(false);
                  },
                  onKeyDown: (event) => {
                    if (event.key === "Enter" && trimmedName !== "" && !creating && !busy && !branchExistsWarning) submitWorktree();
                  },
                  placeholder: t("worktree.name.placeholder"),
                  // dsh 0.2's Modal owns initial focus and restores it after the
                  // dialog closes; a plain React autoFocus runs too early for
                  // that layer. Mark the control with the modal's focus hook.
                  "data-modal-autofocus": true,
                  disabled: creating || busy
                }),
                jsx("label", {
                  style: { fontSize: 12, color: "var(--dsw-alias-label-secondary)" },
                  children: t("worktree.branch.label")
                }),
                jsx(Input, {
                  value: branchValue,
                  onChange: (event) => {
                    const value = event.target.value;
                    setBranch(value);
                    setBranchDirty(value.trim() !== "");
                    setBranchExistsWarning(false);
                  },
                  onKeyDown: (event) => {
                    if (event.key === "Enter" && trimmedName !== "" && !creating && !busy && !branchExistsWarning) submitWorktree();
                  },
                  placeholder: defaultBranch,
                  disabled: creating || busy
                }),
                branchExistsWarning && jsx("div", {
                  role: "alert",
                  style: { fontSize: 12, color: "var(--dsw-alias-state-error-primary)" },
                  children: t("worktree.branch.exists")
                }),
                jsx(Button, {
                  variant: "primary",
                  disabled: trimmedName === "" || creating || busy || branchExistsWarning,
                  onClick: submitWorktree,
                  children: creating ? t("worktree.name.creating") : t("worktree.name.action")
                })
              ]
            }),
            jsxs("div", {
              style: {
                display: "flex",
                flexDirection: "column",
                gap: 8,
                marginTop: 14,
                paddingTop: 14,
                borderTop: "1px solid var(--dsw-alias-border-l2)"
              },
              children: [
                jsx("label", {
                  style: { fontSize: 12, color: "var(--dsw-alias-label-secondary)" },
                  children: t("worktree.folder.label")
                }),
                jsx(Input, {
                  value: path,
                  onChange: (event) => setPath(event.target.value),
                  onKeyDown: (event) => {
                    if (event.key === "Enter" && trimmedPath !== "" && !busy) adoptPath(trimmedPath);
                  },
                  placeholder: t("worktree.folder.placeholder"),
                  disabled: busy
                }),
                jsxs("div", {
                  style: { display: "flex", gap: 8 },
                  children: [
                    jsx(Button, {
                      variant: "outline",
                      disabled: trimmedPath === "" || busy,
                      onClick: () => adoptPath(trimmedPath),
                      children: t("worktree.folder.action")
                    }),
                    jsx(Button, {
                      variant: "ghost",
                      disabled: picking || busy,
                      onClick: browseDirectory,
                      children: t("worktree.folder.browse")
                    })
                  ]
                })
              ]
            }),
            error !== null && jsx("div", {
              role: "alert",
              style: { fontSize: 12, color: "var(--dsw-alias-state-error-primary)", marginTop: 8 },
              children: error
            })
          ]
        }),
        footer: jsx(Button, {
          variant: "outline",
          onClick: onCancel,
          children: t("cancel")
        })
      });
    }

    const ADD_WORKSPACE = "::add-workspace";
    const NEW_WORKTREE = "::new-worktree";

    /**
     * Shadowing occupant for `conversation.hero.workspace`.
     *
     * The owner (ui-conversation) already renders the workspace chip and gives
     * us the picker popover. We add a Worktree chip inline (so it appears right
     * after the workspace selector), re-create the workspace picker menu, and
     * render the worktree creation flow directly.
     */
    function WorkspacePicker(props) {
      const {
        anchorRef,
        selectedId,
        onPick,
        onClose,
        useSessions,
        useWorkspaces,
        createWorkspace,
        createWorktree,
        branchExists,
        listWorktrees,
        pickDirectory,
        archiveSession,
        t
      } = props;

      const workspaceSnapshot = useWorkspaces((state) => state);
      const workspaces = workspaceSnapshot.items;
      const phase = workspaceSnapshot.phase;
      const sessions = useSessions((state) => state);
      const currentSessionId = currentSessionIdOf(sessions);
      const currentSession = currentSessionId === undefined ? undefined : sessions.byId[currentSessionId];
      const currentWorkspace = currentSessionId === undefined
        ? undefined
        : workspaces.find((workspace) => workspace.sessionIds.includes(currentSessionId));

      const [worktreeFlowOpen, setWorktreeFlowOpen] = useState(false);
      const [pickingFolder, setPickingFolder] = useState(false);
      const [pickingWorkspace, setPickingWorkspace] = useState(false);
      const [errorOpen, setErrorOpen] = useState(false);
      const [modalError, setModalError] = useState(null);
      const [errorRetry, setErrorRetry] = useState(null);
      const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
      const [worktreeMenuOpen, setWorktreeMenuOpen] = useState(false);
      const [openingWorktree, setOpeningWorktree] = useState(false);
      const [probe, setProbe] = useState(null);
      const [probePhase, setProbePhase] = useState("idle");
      const probeSeq = useRef(0);
      const lastProbeRoot = useRef(undefined);
      const listWorktreesRef = useRef(listWorktrees);
      listWorktreesRef.current = listWorktrees;
      const worktreeAnchorRef = useRef(null);

      const busy = pickingFolder || pickingWorkspace || openingWorktree;

      const getWorkspaceAnchorRect = useCallback(
        () => anchorRef?.current?.getBoundingClientRect() ?? null,
        [anchorRef]
      );
      const getWorktreeAnchorRect = useCallback(
        () => worktreeAnchorRef.current?.getBoundingClientRect() ?? null,
        []
      );

      const selectedWorkspace = workspaces.find((workspace) => workspace.workspaceId === selectedId);
      const displayWorkspace = selectedWorkspace ?? currentWorkspace;
      const displayPath = displayWorkspace?.path;
      // The source checkout for a new branch: the selected workspace, or the
      // session cwd when the workspace list has not resolved yet. Git still
      // answers for the repository that contains it.
      const sourcePath = displayPath ??
        (typeof currentSession?.cwd === "string" && currentSession.cwd !== "" ? currentSession.cwd : undefined);

      // Repository root claimed by dsh's own path convention. This is only a
      // hint: the authoritative main checkout comes from the git probe below,
      // which also recognizes worktrees created outside `.dsh/worktrees`.
      const registryRootPath = displayWorkspace?.worktree
        ? displayWorkspace.rootPath
        : displayWorkspace?.path;
      // Enumerate from the root project whenever dsh already names it; this
      // keeps the selector complete even when the selected worktree itself is
      // temporarily unavailable and avoids a redundant probe between siblings.
      const probePath = registryRootPath ?? sourcePath;

      const menuState = worktreeMenuState({
        workspacePath: probePath,
        rootPath: registryRootPath,
        probe,
        workspaces,
        mainLabel: t("mainWorktree")
      });
      const repoRootPath = menuState.repoRoot;
      const displayWorktreeItem = displayPath === undefined
        ? undefined
        : menuState.items.find((item) => samePath(item.path, displayPath));
      const displayIsWorktree = displayWorkspace !== undefined &&
        (displayWorkspace.worktree === true ||
          (displayWorktreeItem !== undefined && displayWorktreeItem.main !== true));
      const displayWorktreeName = displayWorktreeItem !== undefined && displayWorktreeItem.main !== true
        ? displayWorktreeItem.label
        : displayWorkspace?.worktree === true
          ? displayWorkspace.worktreeName
          : undefined;

      const rootWorkspace = repoRootPath === undefined
        ? undefined
        : workspaces.find((workspace) => workspace.worktree !== true && samePath(workspace.path, repoRootPath));
      const displayIsMainWorkspace = displayWorkspace !== undefined &&
        rootWorkspace !== undefined &&
        !displayIsWorktree &&
        samePath(displayWorkspace.path, rootWorkspace.path);

      const workspaceChipLabel = displayIsWorktree
        ? (rootWorkspace?.title ??
            (displayWorkspace?.worktree ? displayWorkspace.rootWorkspaceTitle : undefined) ??
            (repoRootPath !== undefined ? pathBasename(repoRootPath) : undefined))
        : displayWorkspace?.title ?? (currentSession?.cwd !== undefined ? pathBasename(currentSession.cwd) : undefined);
      const workspaceMenuSelectedId = displayIsWorktree
        ? (rootWorkspace?.workspaceId ??
            (displayWorkspace?.worktree ? displayWorkspace.rootWorkspaceId : undefined))
        : displayWorkspace?.workspaceId;
      const worktreeChipLabel = displayWorktreeName ??
        (displayIsMainWorkspace ? t("mainWorktree") : t("worktreeChip"));

      // Probe the root project's worktrees when that project changes and every
      // time the menu opens, so checkouts created by git or by another dsh
      // session show up without reloading the page. `lastProbeRoot` avoids a
      // refetch when the menu merely closes, and switching between siblings in
      // the same project reuses the current probe.
      useEffect(() => {
        if (probePath === undefined) {
          probeSeq.current += 1;
          lastProbeRoot.current = undefined;
          setProbe(null);
          setProbePhase("idle");
          return;
        }
        const alreadyProbed = lastProbeRoot.current !== undefined && samePath(lastProbeRoot.current, probePath);
        if (!worktreeMenuOpen && alreadyProbed) return;
        lastProbeRoot.current = probePath;
        const seq = ++probeSeq.current;
        setProbePhase("loading");
        Promise.resolve()
          .then(() => listWorktreesRef.current(probePath))
          .then((value) => {
            if (seq !== probeSeq.current) return;
            setProbe({
              root: probePath,
              repoRoot: value?.repoRoot ?? probePath,
              worktrees: Array.isArray(value?.worktrees) ? value.worktrees : []
            });
            setProbePhase("ready");
          })
          .catch(() => {
            if (seq !== probeSeq.current) return;
            setProbePhase("error");
          });
      }, [probePath, worktreeMenuOpen]);

      // Switching to a different workspace/repo invalidates the worktree menu.
      useEffect(() => {
        setWorktreeMenuOpen(false);
      }, [probePath]);

      // Keep the original WorkspaceChip (and its exact style). We only patch the
      // visible label text after React renders it: the workspace chip should show
      // the root workspace name when the current workspace is a worktree. The
      // effect deliberately runs after every render so React text updates can
      // never stick with the old worktree title.
      //
      // We also own the chip's click behavior with a native listener that stops
      // propagation in the bubble phase: the original React onClick toggles
      // ui-conversation's `pickerOpen`, while our menu is driven by local state.
      // Letting both run makes the menu look "always open" (outside-pointerdown
      // closes it, then the chip click toggles it right back open). Stopping the
      // native event before it reaches React's root delegation prevents the
      // React onClick from firing at all.
      const workspaceChipLabelRef = useRef(workspaceChipLabel);
      workspaceChipLabelRef.current = workspaceChipLabel;
      useEffect(() => {
        const node = anchorRef?.current;
        if (node === undefined || node === null) return;
        const label = workspaceChipLabelRef.current;
        if (label === undefined) return;
        const span = node.querySelector("span");
        if (span !== null) span.textContent = label;
      });
      useEffect(() => {
        const node = anchorRef?.current;
        if (node === undefined || node === null) return;
        const onClick = (event) => {
          event.preventDefault();
          event.stopPropagation();
          setWorkspaceMenuOpen((value) => !value);
        };
        node.addEventListener("click", onClick);
        node.setAttribute("aria-expanded", String(workspaceMenuOpen));
        return () => {
          node.removeEventListener("click", onClick);
        };
      }, [anchorRef, workspaceMenuOpen]);

      const showError = useCallback((message, retry) => {
        setModalError(message);
        setErrorRetry(typeof retry === "function" ? retry : null);
        setErrorOpen(true);
      }, []);

      const openWorktreeFlow = useCallback(() => {
        setErrorOpen(false);
        setModalError(null);
        setErrorRetry(null);
        setWorktreeFlowOpen(true);
        onClose();
      }, [onClose]);

      // "Add workspace" keeps its original meaning: pick an existing folder.
      const openWorkspaceFlow = useCallback(async () => {
        setErrorOpen(false);
        setModalError(null);
        setErrorRetry(null);
        onClose();
        setPickingWorkspace(true);
        try {
          const path = await pickDirectory();
          if (path === null) return;
          const workspace = await createWorkspace({ path });
          onPick(workspace.workspaceId);
        } catch (reason) {
          showError(reason instanceof Error ? reason.message : String(reason), openWorkspaceFlow);
        } finally {
          setPickingWorkspace(false);
        }
      }, [createWorkspace, onClose, onPick, pickDirectory, showError]);

      const adoptDirectory = (path) =>
        createWorkspace({ path })
          .then((workspace) => {
            setWorktreeFlowOpen(false);
            onPick(workspace.workspaceId);
          })
          .catch((reason) => {
            setWorktreeFlowOpen(false);
            showError(reason instanceof Error ? reason.message : String(reason), openWorktreeFlow);
          });

      const worktreeFlowOwner = {
        open: worktreeFlowOpen,
        busy: pickingFolder,
        onPicked: (path) => {
          setPickingFolder(true);
          adoptDirectory(path).finally(() => {
            setPickingFolder(false);
          });
        },
        onCancel: () => {
          setWorktreeFlowOpen(false);
        }
      };

      const workspaceItems = workspaces
        .filter((workspace) => workspace.worktree !== true)
        .map((workspace) => ({
          id: workspace.workspaceId,
          label: workspace.title,
          icon: jsx(IconFolderCloseRegular, {}),
          disabled: busy
        }));
      const workspaceFooter = [{
        id: ADD_WORKSPACE,
        label: t("addWorkspace"),
        icon: jsx(IconPlusOutlineRegular, {}),
        disabled: busy
      }];

      const worktreeItems = menuState.items.map((item) => ({
        id: item.id,
        label: item.label,
        icon: jsx(WorktreeIcon, {}),
        disabled: busy
      }));
      if (menuState.items.length === 0 && probePhase === "loading") {
        worktreeItems.push({
          id: "::worktree-list-loading",
          label: t("picker.loading"),
          icon: jsx(WorktreeIcon, {}),
          disabled: true
        });
      } else if (menuState.items.length === 0 && probePhase === "error") {
        worktreeItems.push({
          id: "::worktree-list-error",
          label: t("worktree.listFailed"),
          icon: jsx(WorktreeIcon, {}),
          disabled: true
        });
      }
      const worktreeFooter = [{
        id: NEW_WORKTREE,
        label: t("worktree.new"),
        icon: jsx(IconPlusOutlineRegular, {}),
        disabled: busy
      }];

      // Select a workspace. When the current session is a blank session sitting
      // in a worktree and the target is a DIFFERENT worktree (or the main
      // checkout of the same repo), archive the old blank session so the
      // sidebar "New Session" item appears to move into the target workspace.
      const switchWorkspace = (workspaceId, targetWorkspace, targetIsWorktree = false) => {
        const target = targetWorkspace ?? workspaces.find((workspace) => workspace.workspaceId === workspaceId);
        const oldSessionId = currentSessionId;
        const oldWorkspace = currentWorkspace;
        const oldSessionBlank = currentSession?.blank === true;
        const targetIsSameRepoMain = target !== undefined &&
          target.worktree !== true &&
          repoRootPath !== undefined &&
          samePath(target.path, repoRootPath);
        onPick(workspaceId);
        if (
          displayIsWorktree &&
          oldSessionBlank &&
          oldSessionId !== undefined &&
          target !== undefined &&
          target.workspaceId !== oldWorkspace?.workspaceId &&
          (targetIsWorktree || target.worktree === true || targetIsSameRepoMain)
        ) {
          Promise.resolve()
            .then(() => archiveSession(oldSessionId))
            .catch(() => {});
        }
      };

      // A probed checkout may not be a dsh Workspace yet. `workspaces.create`
      // idempotently resolves one over an existing directory, so adopting the
      // path is safe even when another spelling of it is already registered.
      const openProbedWorktree = (item) => {
        if (openingWorktree) return;
        setOpeningWorktree(true);
        setErrorOpen(false);
        setModalError(null);
        setErrorRetry(null);
        createWorkspace({ path: item.path })
          .then((workspace) => {
            switchWorkspace(workspace.workspaceId, workspace, item.main !== true);
          })
          .catch((reason) => {
            showError(
              reason instanceof Error ? reason.message : String(reason),
              () => openProbedWorktree(item)
            );
          })
          .finally(() => setOpeningWorktree(false));
      };

      const handleWorkspaceSelect = (id) => {
        setWorkspaceMenuOpen(false);
        if (id === ADD_WORKSPACE) {
          openWorkspaceFlow();
          return;
        }
        switchWorkspace(id);
      };

      const handleWorktreeSelect = (id) => {
        setWorktreeMenuOpen(false);
        if (id === NEW_WORKTREE) {
          openWorktreeFlow();
          return;
        }
        const item = menuState.items.find((entry) => entry.id === id);
        if (item === undefined) return;
        if (item.workspaceId !== undefined) {
          switchWorkspace(item.workspaceId, undefined, item.main !== true);
          return;
        }
        openProbedWorktree(item);
      };

      return jsxs(Fragment, {
        children: [
          jsxs("button", {
            ref: worktreeAnchorRef,
            type: "button",
            "aria-label": t("worktreeChip.aria"),
            "aria-haspopup": "menu",
            "aria-expanded": worktreeMenuOpen,
            onClick: () => setWorktreeMenuOpen((value) => !value),
            style: {
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              height: 28,
              padding: "0 10px",
              border: "1px solid var(--dsw-alias-border-l2)",
              borderRadius: 999,
              background: "var(--dsw-alias-button-elevated-fill)",
              color: "var(--dsw-alias-label-primary)",
              cursor: "pointer",
              fontSize: 13,
              fontWeight: 500,
              lineHeight: "20px",
              whiteSpace: "nowrap",
              maxWidth: 260
            },
            children: [
              jsx(WorktreeIcon, { size: 16 }),
              jsx("span", {
                style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
                children: worktreeChipLabel
              })
            ]
          }),
          // Menu anchoring spans two dsh cores. 0.2.1 positions a portaled
          // list from the `getAnchorRect` callback; 0.2.2 removed that prop
          // and positions the list with CSS anchor positioning from
          // `anchorRef` (the external trigger) or `anchorPoint`. Sending only
          // the callback leaves `anchor: null` with no anchor element, so the
          // list seats itself on Menu's own empty wrapper span — which sits
          // right after the Worktree chip — and the workspace dropdown opens
          // under the Worktree selector instead of the Workspace chip. Both
          // props are forwarded; each core ignores the one it does not know.
          jsx(Menu, {
            open: workspaceMenuOpen,
            anchor: null,
            anchorRef,
            items: workspaceItems,
            footer: workspaceFooter,
            selectedId: workspaceMenuSelectedId,
            onSelect: handleWorkspaceSelect,
            onClose: () => setWorkspaceMenuOpen(false),
            side: "bottom",
            portal: true,
            getAnchorRect: getWorkspaceAnchorRect
          }),
          workspaceMenuOpen && phase === "pending" && jsx("div", {
            role: "status",
            style: { fontSize: 12, color: "var(--dsw-alias-label-tertiary)" },
            children: t("picker.loading")
          }),
          jsx(Menu, {
            open: worktreeMenuOpen,
            anchor: null,
            anchorRef: worktreeAnchorRef,
            items: worktreeItems,
            footer: worktreeFooter,
            selectedId,
            onSelect: handleWorktreeSelect,
            onClose: () => setWorktreeMenuOpen(false),
            side: "bottom",
            portal: true,
            getAnchorRect: getWorktreeAnchorRect
          }),
          jsx(WorktreeDirectoryFlow, {
            open: worktreeFlowOpen,
            busy: pickingFolder,
            onPicked: worktreeFlowOwner.onPicked,
            onCancel: worktreeFlowOwner.onCancel,
            createWorktree,
            branchExists,
            pickDirectory,
            root: sourcePath,
            t
          }),
          jsx(Modal, {
            open: errorOpen,
            onClose: () => setErrorOpen(false),
            closeLabel: t("close"),
            title: t("folderError.title"),
            footer: jsxs(Fragment, {
              children: [
                jsx(Button, {
                  variant: "outline",
                  onClick: () => setErrorOpen(false),
                  children: t("cancel")
                }),
                errorRetry !== null && jsx(Button, {
                  variant: "primary",
                  onClick: () => {
                    setErrorOpen(false);
                    errorRetry();
                  },
                  children: t("retry")
                })
              ]
            }),
            children: jsx("div", {
              role: "alert",
              style: { fontSize: 13, color: "var(--dsw-alias-label-secondary)" },
              children: modalError
            })
          })
        ]
      });
    }
    /**
     * Confirmation dialog for deleting a worktree workspace.
     *
     * The workspace itself is always deleted. The user may optionally delete
     * the git worktree directory, and if so may also delete its branch. The
     * dialog stays open until the workspace deletion succeeds.
     */
    function WorktreeDeleteDialog({ workspace, t, officialT, onCancel, performDelete, onDeleted }) {
      const [deleteWorktree, setDeleteWorktree] = useState(false);
      const [deleteBranch, setDeleteBranch] = useState(false);
      const [deleting, setDeleting] = useState(false);
      const [error, setError] = useState(null);

      const confirm = async () => {
        if (deleting) return;
        setDeleting(true);
        setError(null);
        try {
          const result = await performDelete(deleteWorktree, deleteBranch);
          onDeleted(result);
        } catch (reason) {
          setDeleting(false);
          setError(reason instanceof Error ? reason.message : String(reason));
        }
      };

      const checkboxStyle = {
        display: "flex",
        alignItems: "center",
        gap: 8,
        fontSize: 13,
        color: "var(--dsw-alias-label-secondary)"
      };

      return jsx(Modal, {
        open: true,
        onClose: deleting ? () => {} : onCancel,
        closeLabel: t("cancel"),
        title: t("delete.title"),
        description: officialT("delete.desc", { name: workspace.title }),
        footer: jsxs(Fragment, {
          children: [
            jsx(Button, {
              variant: "outline",
              disabled: deleting,
              onClick: onCancel,
              children: t("delete.cancel")
            }),
            jsx(Button, {
              variant: "primary",
              disabled: deleting,
              onClick: confirm,
              children: t("delete.workspace.action")
            })
          ]
        }),
        children: jsxs(Fragment, {
          children: [
            jsx("div", {
              style: { fontSize: 12, color: "var(--dsw-alias-label-tertiary)", marginBottom: 8 },
              children: t("delete.worktree.description", { name: workspace.title })
            }),
            jsxs("label", {
              style: checkboxStyle,
              children: [
                jsx("input", {
                  type: "checkbox",
                  checked: deleteWorktree,
                  disabled: deleting,
                  onChange: (event) => {
                    setDeleteWorktree(event.target.checked);
                    if (!event.target.checked) setDeleteBranch(false);
                  }
                }),
                jsx("span", { children: t("delete.worktree.checkbox") })
              ]
            }),
            jsxs("label", {
              style: { ...checkboxStyle, marginTop: 8, opacity: deleteWorktree ? 1 : 0.5 },
              children: [
                jsx("input", {
                  type: "checkbox",
                  checked: deleteBranch,
                  disabled: deleting || !deleteWorktree,
                  onChange: (event) => setDeleteBranch(event.target.checked)
                }),
                jsx("span", { children: t("delete.branch.checkbox") })
              ]
            }),
            deleting && jsx("div", {
              role: "status",
              style: { fontSize: 12, color: "var(--dsw-alias-label-tertiary)", marginTop: 8 },
              children: t("delete.pending")
            }),
            error !== null && jsx("div", {
              role: "alert",
              style: { fontSize: 12, color: "var(--dsw-alias-state-error-primary)", marginTop: 8 },
              children: error
            })
          ]
        })
      });
    }

    /**
     * Required client services.
     *
     * dsh 0.2 moved directory picking onto the `uiWorkspace` capability, so the
     * plugin now depends on that service in addition to the 0.1 services. The
     * worktree terminal panel reads the terminal controller's browser model
     * (`webTerminals`), the Remote gateway it streams through, the shortcut
     * service and the theme's standard `useTheme` hook.
     */
    const inject = [
      "slots",
      "workspaces",
      "connection",
      "locale",
      "uiWorkspace",
      "webTerminals",
      "remote",
      "shortcuts",
      "sessions"
    ];

    /**
     * Mount a promise-based modal. Resolves `"deleted"` only after the
     * workspace deletion succeeds, or `"cancel"` when the user cancels.
     */
    function requestWorktreeDelete(workspace, t, officialT, performDelete, onDeleted) {
      return new Promise((resolve) => {
        const container = document.createElement("div");
        document.body.appendChild(container);
        const root = createRoot(container);
        const settle = (value) => {
          root.unmount();
          container.remove();
          resolve(value);
        };
        root.render(
          jsx(WorktreeDeleteDialog, {
            workspace,
            t,
            officialT,
            onCancel: () => settle("cancel"),
            performDelete,
            onDeleted: (result) => {
              settle("deleted");
              onDeleted(result);
            }
          })
        );
      });
    }

    /** Recursively replace the workspace delete request callback in the sidebar tree. */
    function patchDeleteRequest(node, helpers) {
      if (!react.isValidElement(node)) return node;
      const { props } = node;
      if (typeof props?.onDeleteRequest === "function") {
        const originalOnDeleteRequest = props.onDeleteRequest;
        return react.cloneElement(node, {
          onDeleteRequest: (workspaceId, title) => {
            const workspace = helpers.workspaces.find((item) => item.workspaceId === workspaceId);
            if (workspace === undefined || !isWorktreePath(workspace.path)) {
              originalOnDeleteRequest(workspaceId, title);
              return;
            }
            handleWorktreeDeleteRequest(workspace, helpers);
          }
        });
      }
      const children = props?.children;
      if (children === undefined || children === null) return node;
      const nextChildren = Array.isArray(children)
        ? children.map((child) => patchDeleteRequest(child, helpers))
        : patchDeleteRequest(children, helpers);
      return react.cloneElement(node, { children: nextChildren });
    }

    /** Run the plugin's worktree deletion flow before dsh's own confirm modal. */
    async function handleWorktreeDeleteRequest(workspace, helpers) {
      await requestWorktreeDelete(
        workspace,
        helpers.t,
        helpers.officialT,
        async (deleteWorktree, deleteBranch) => {
          let branchDeleted = false;
          let branchDeleteRefused = false;
          if (deleteWorktree) {
            const method = deleteBranch ? "worktree/remove" : "worktree/removeWorktree";
            const result = await helpers.connection.rpc.call(
              "/api",
              method,
              { args: { path: workspace.path, root: workspace.rootPath } }
            );
            if (!result.ok) {
              throw new Error(result.error?.message ?? helpers.t("delete.failed"));
            }
            if (deleteBranch) {
              branchDeleted = result.value?.branchDeleted === true;
              branchDeleteRefused = result.value?.branchDeleteRefused === true;
            }
          }
          await helpers.deleteWorkspace(workspace.workspaceId);
          return { deleteWorktree, deleteBranch, branchDeleted, branchDeleteRefused };
        },
        (result) => helpers.onDeleted(result)
      );
    }

    /**
     * Patch the sidebar workspace browser so deleting a worktree workspace asks
     * first (before dsh's own confirm modal). Non-worktree workspaces keep the
     * original delete confirmation.
     */
    function patchSidebarDeleteFlow(ctx, connection, tWorktree) {
      const patchedEntries = new WeakSet();
      const restorers = [];
      const patch = () => {
        const entries = ctx.slots.entries("sidebar.workspaces");
        for (const entry of entries) {
          if ((entry.options.priority ?? 0) !== 0 || typeof entry.component !== "function") continue;
          if (patchedEntries.has(entry)) continue;
          patchedEntries.add(entry);
          const OriginalWorkspaceBrowser = entry.component;
          const Wrapped = function WorktreeSidebarBrowser(props) {
            const [toast, setToast] = useState(null);
            const toastSeq = useRef(0);
            const showToast = useCallback((text) => {
              toastSeq.current += 1;
              setToast({ seq: toastSeq.current, text });
            }, []);
            const dismissToast = useCallback(() => setToast(null), []);
            const workspaceSnapshot = props.useWorkspaces((state) => state);
            const originalElement = OriginalWorkspaceBrowser(props);
            // Only the delete request is patched. Do not rewrite Workspace
            // titles (or the `workspaces` props that carry them): dsh 0.2's
            // rename dialog reads those titles as strings and calls
            // `displayTitle.trim()` on them, so a React-node title crashes the
            // whole `sidebar.workspaces` entry and empties the sidebar.
            const patchedElement = patchDeleteRequest(originalElement, {
              workspaces: workspaceSnapshot.items,
              connection,
              t: tWorktree,
              officialT: props.t,
              deleteWorkspace: props.deleteWorkspace,
              onDeleted: (result) => showToast(
                result.deleteWorktree
                  ? result.deleteBranch
                    ? result.branchDeleted
                      ? tWorktree("delete.toast.worktreeBranch")
                      : result.branchDeleteRefused
                        ? tWorktree("delete.toast.worktreeBranchKept")
                        : tWorktree("delete.toast.worktree")
                    : tWorktree("delete.toast.worktree")
                  : tWorktree("delete.toast.workspace")
              )
            });
            return jsxs(Fragment, {
              children: [
                patchedElement,
                toast !== null && jsx(Toast, {
                  key: toast.seq,
                  text: toast.text,
                  onDone: dismissToast
                })
              ]
            });
          };
          entry.component = Wrapped;
          restorers.push(() => {
            if (entry.component === Wrapped) entry.component = OriginalWorkspaceBrowser;
          });
        }
      };
      patch();
      const unsubscribe = ctx.slots.subscribe("sidebar.workspaces", patch);
      return () => {
        unsubscribe();
        for (const restore of restorers.splice(0)) restore();
      };
    }

    /**
     * Decorate the workspace list with worktree metadata.
     *
     * Titles are deliberately left untouched: dsh 0.2's workspace browser
     * displays worktrees natively (nested under their repository in the
     * workspace tree, or by directory name in the flat list), and the rename
     * dialog requires `workspace.title` to be a plain string.
     */
    function decorateWorkspaceSnapshot(source) {
      if (source === null || typeof source !== "object" || !Array.isArray(source.items)) return source;
      const byPath = new Map(source.items.map((workspace) => [workspace.path, workspace]));
      let changed = false;
      const items = source.items.map((workspace) => {
        const info = worktreePathInfo(workspace.path);
        if (info !== null) {
          const rootWorkspace = byPath.get(info.rootPath);
          const rootWorkspaceTitle = rootWorkspace !== undefined && worktreePathInfo(rootWorkspace.path) === null
            ? rootWorkspace.title
            : pathBasename(info.rootPath);
          const next = {
            ...workspace,
            worktree: true,
            worktreeName: info.name,
            rootPath: info.rootPath,
            rootWorkspaceId: rootWorkspace?.workspaceId,
            rootWorkspaceTitle
          };
          if (next.worktreeName !== workspace.worktreeName || next.rootWorkspaceTitle !== workspace.rootWorkspaceTitle || next.rootWorkspaceId !== workspace.rootWorkspaceId) {
            changed = true;
          }
          return next;
        }
        const next = workspace.worktree === false ? workspace : { ...workspace, worktree: false };
        if (next !== workspace) changed = true;
        return next;
      });
      return changed ? { ...source, items } : source;
    }

    /**
     * Patch the workspace snapshot store so every consumer (sidebar, hero,
     * pickers) sees the worktree metadata. Titles are passed through unchanged.
     */
    function patchWorkspaceSnapshot(workspaces) {
      const store = workspaces.list;
      const originalGetSnapshot = store.getSnapshot.bind(store);
      let cachedSource;
      let cachedValue;
      store.getSnapshot = () => {
        const source = originalGetSnapshot();
        if (source === cachedSource) return cachedValue;
        cachedSource = source;
        cachedValue = decorateWorkspaceSnapshot(source);
        return cachedValue;
      };
    }

    // ===================================================================
    // Worktree terminal panel
    //
    // One bottom panel per worktree: every terminal of every session whose
    // workspace is that worktree, shared across session switches. Terminals
    // stay owned by their session on the Host; this panel only lists them
    // (ctx.webTerminals.watch) and attaches views (ctx.webTerminals.view),
    // the same model the per-session right sidebar uses.
    // ===================================================================

    /** localStorage keys of the panel's presentation state. */
    const PANEL_STATE_OPEN = "dsh.worktree.terminals.v1.open";
    const PANEL_STATE_HEIGHT = "dsh.worktree.terminals.v1.height";
    /** Sessions known to own terminals of a checkout, by checkout path. */
    const PANEL_STATE_SESSIONS = "dsh.worktree.terminals.v1.sessions";

    /** Height range of the bottom panel, in dvh. */
    const PANEL_MIN_HEIGHT = 15;
    const PANEL_MAX_HEIGHT = 80;
    const PANEL_DEFAULT_HEIGHT = 35;
    /** Order that places the toggle last among header utilities, beside the right-sidebar toggle. */
    const HEADER_UTILITIES_ORDER = 100;
    const SHORTCUT_ID = "worktree.terminals.toggle";

    /** Command ids reported by the panel-local shortcut overlay. */
    const PANEL_SHORTCUT_ACTIONS = {
      split: "worktree.terminals.split",
      newTerminal: "worktree.terminals.new",
      closeTab: "worktree.terminals.closeTab",
      focusLeft: "worktree.terminals.focusLeft",
      focusRight: "worktree.terminals.focusRight"
    };

    /**
     * Map one raw key gesture to a terminal-panel action.
     *
     * Mod is primary: Command on macOS and Control elsewhere. The focus pairs
     * stay Control on every platform, as requested, rather than following
     * primary onto Command on macOS.
     *
     * @param {object} gesture - physical key code and modifier flags.
     * @param {string} platform - receiving device platform.
     * @returns {keyof typeof PANEL_SHORTCUT_ACTIONS | undefined} the action.
     */
    function panelShortcutAction(gesture, platform) {
      if (gesture === null || typeof gesture !== "object") return undefined;
      const primary = platform === "macos" ? "meta" : "control";
      const modifiers = ["control", "alt", "shift", "meta"].filter((name) => gesture[name] === true);
      if (modifiers.length !== 1) return undefined;
      if (gesture.code === "Backslash" && modifiers[0] === primary) return "split";
      if (gesture.code === "KeyN" && modifiers[0] === primary) return "newTerminal";
      if (gesture.code === "KeyW" && modifiers[0] === primary) return "closeTab";
      if (gesture.code === "KeyH" && modifiers[0] === "control") return "focusLeft";
      if (gesture.code === "KeyL" && modifiers[0] === "control") return "focusRight";
      return undefined;
    }


    /**
     * Minimal external-store for React's useSyncExternalStore.
     *
     * @param {unknown} initial - initial snapshot.
     * @returns {{ getSnapshot: () => unknown, subscribe: (listener: () => void) => () => void, set: (next: unknown | ((current: any) => unknown)) => void }} the store.
     */
    function createSnapshotStore(initial) {
      let current = initial;
      const listeners = new Set();
      return {
        getSnapshot: () => current,
        subscribe(listener) {
          listeners.add(listener);
          return () => {
            listeners.delete(listener);
          };
        },
        set(next) {
          current = typeof next === "function" ? next(current) : next;
          for (const listener of [...listeners]) listener();
        }
      };
    }

    /** Read a localStorage value; storage being unavailable leaves the default. */
    function readStorage(key, fallback) {
      try {
        const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(key);
        return raw === null ? fallback : JSON.parse(raw);
      } catch {
        return fallback;
      }
    }

    /** Write a localStorage value; failures are ignored. */
    function writeStorage(key, value) {
      try {
        if (typeof localStorage !== "undefined") localStorage.setItem(key, JSON.stringify(value));
      } catch {
        // Private browsing or quota failure leaves this launch usable.
      }
    }

    /**
     * Install a stylesheet owned by this plugin and return its remover.
     *
     * The element is always replaced rather than skipped: a plugin reload must not
     * leave the previous generation's rules in the page.
     * @param {string} id - element id, unique per stylesheet.
     * @param {string} css - theme-token rules.
     * @returns {() => void} removes the element.
     */
    function injectStyle(id, css) {
      if (typeof document === "undefined") return () => {};
      document.getElementById(id)?.remove();
      const element = document.createElement("style");
      element.id = id;
      element.textContent = css;
      document.head.appendChild(element);
      return () => { if (element.isConnected) element.remove(); };
    }

    /**
     * The checkout a Session works in, as the panel's scope key.
     *
     * DSH launches an interactive terminal in the Session's live working
     * directory. On 0.4 that directory is the `workingDirectory` projection,
     * and Workspace membership no longer implies it: a Session can enter or
     * leave a worktree while staying accounted to the same Workspace. The
     * scope therefore follows the projected directory first, matching it to a
     * Workspace by path when one exists (a worktree workspace is named after
     * the worktree, a main checkout after its workspace), and otherwise uses
     * the path as the scope key. Older cores without that projection keep the
     * former workspace-membership, recorded-worktree and header-cwd fallback.
     *
     * @param {string | undefined} sessionId - the Session.
     * @param {{ byId?: Record<string, any> } | undefined} sessions - Session list snapshot (`useSessions`).
     * @param {{ items?: Array<object> } | undefined} workspaces - decorated workspace snapshot.
     * @returns {{ key: string, label: string, path: string } | null} the scope, or null for an unknown Session.
     */
    function worktreeKeyOf(sessionId, sessions, workspaces) {
      const row = sessionId === undefined ? undefined : sessions?.byId?.[sessionId];
      if (row === undefined) return null;
      const items = Array.isArray(workspaces?.items) ? workspaces.items : [];
      // The live working directory is where the Host launches this Session's terminal.
      const live = row.projectionValues?.workingDirectory;
      if (typeof live === "string" && live !== "") {
        const workspace = items.find((candidate) => samePath(candidate?.path, live));
        if (workspace !== undefined) {
          return {
            key: `workspace:${workspace.workspaceId}`,
            label: workspace.worktree === true ? (workspace.worktreeName ?? pathBasename(workspace.path)) : (workspace.title ?? pathBasename(workspace.path)),
            path: live
          };
        }
        return { key: `path:${normalizeFilePath(live)}`, label: pathBasename(live), path: live };
      }
      // Older cores do not project the working directory. There a listed
      // Session's own workspace is authoritative; the list's cwd is the
      // Session's original directory, so a recorded forge-worktree move
      // outranks a workspace matched only by that cwd.
      const recorded = row.projectionValues?.sessionWorktree;
      const listed = items.find((candidate) => Array.isArray(candidate?.sessionIds) && candidate.sessionIds.includes(sessionId));
      const workspace = listed !== undefined ? listed
        : recorded !== null && typeof recorded?.path === "string" ? undefined
          : typeof row.cwd === "string" ? items.find((candidate) => samePath(candidate?.path, row.cwd)) : undefined;
      if (workspace !== undefined) {
        return {
          key: `workspace:${workspace.workspaceId}`,
          label: workspace.worktree === true ? (workspace.worktreeName ?? pathBasename(workspace.path)) : (workspace.title ?? pathBasename(workspace.path)),
          path: workspace.path
        };
      }
      if (recorded !== null && typeof recorded?.path === "string") {
        return { key: `path:${normalizeFilePath(recorded.path)}`, label: pathBasename(recorded.path), path: recorded.path };
      }
      if (typeof row.cwd === "string" && row.cwd !== "") {
        return { key: `path:${normalizeFilePath(row.cwd)}`, label: pathBasename(row.cwd), path: row.cwd };
      }
      return null;
    }

    /**
     * Every listed Session working in the given scope, the on-screen one included.
     *
     * @param {{ key: string } | null} scope - the worktree scope.
     * @param {{ byId?: Record<string, any> } | undefined} sessions - Session list snapshot.
     * @param {{ items?: Array<object> } | undefined} workspaces - decorated workspace snapshot.
     * @returns {string[]} Session ids, in list order.
     */
    function scopeSessionIds(scope, sessions, workspaces) {
      if (scope === null) return [];
      const byId = sessions?.byId ?? {};
      return Object.keys(byId).filter((id) => worktreeKeyOf(id, sessions, workspaces)?.key === scope.key);
    }

    /**
     * Sessions whose terminal rosters can contain a terminal started in this
     * checkout.
     *
     * A terminal belongs to the directory it was started in, not to the
     * Session's current directory: a Session keeps its running terminals when
     * it enters or leaves a worktree. Sessions working here now are watched,
     * and so are every member of the Workspace at this checkout, because a
     * member that moved away still owns terminals started here.
     *
     * @param {{ key: string, path: string } | null} scope - the checkout scope.
     * @param {{ byId?: Record<string, any> } | undefined} sessions - Session list snapshot.
     * @param {{ items?: Array<object> } | undefined} workspaces - decorated workspace snapshot.
     * @returns {string[]} Session ids, in list order, to watch.
     */
    function scopeWatchSessionIds(scope, sessions, workspaces) {
      if (scope === null) return [];
      const ids = new Set(scopeSessionIds(scope, sessions, workspaces));
      for (const workspace of Array.isArray(workspaces?.items) ? workspaces.items : []) {
        if (!samePath(workspace?.path, scope.path)) continue;
        for (const sessionId of Array.isArray(workspace?.sessionIds) ? workspace.sessionIds : []) {
          if (sessions?.byId?.[sessionId] !== undefined) ids.add(sessionId);
        }
      }
      return Object.keys(sessions?.byId ?? {}).filter((id) => ids.has(id));
    }

    /** Short, stable display title of a Session for tab labels. */
    function sessionTitleOf(sessions, sessionId) {
      const row = sessions?.byId?.[sessionId];
      const title = typeof row?.displayTitle === "string" ? row.displayTitle.trim() : "";
      return title === "" ? String(sessionId).slice(0, 8) : title;
    }

    /**
     * A Session's live local directory: the current working-directory
     * projection, a recorded worktree on older cores, or its original cwd.
     */
    function workingDirectoryOf(row) {
      const live = row?.projectionValues?.workingDirectory;
      if (typeof live === "string" && live !== "") return live;
      const recorded = row?.projectionValues?.sessionWorktree;
      if (recorded !== null && typeof recorded?.path === "string") return recorded.path;
      return typeof row?.cwd === "string" && row.cwd !== "" ? row.cwd : undefined;
    }

    /**
     * Flatten the per-Session rosters into the panel's tab list.
     *
     * Terminals this panel created keep their own view key and content id so
     * the model instance survives the roster arrival; other terminals are
     * recovered by their Host identity. Sessions are ordered by title and
     * each roster keeps its Host order.
     *
     * @param {string[]} sessionIds - scoped Sessions.
     * @param {Map<string, readonly object[]>} lists - latest roster per Session.
     * @param {Map<string, object>} own - tabs this panel created, by roster key.
     * @param {{ byId?: Record<string, any> } | undefined} sessions - Session list snapshot.
     * @returns {Array<{ rosterKey: string, sessionId: string, id: string, key: string, contentId: string, info: object | undefined, sessionTitle: string, cwd: string | undefined }>} the tabs.
     */
    function rosterEntries(sessionIds, lists, own, sessions) {
      const ordered = [...new Set(sessionIds)].sort((a, b) => {
        const byTitle = sessionTitleOf(sessions, a).localeCompare(sessionTitleOf(sessions, b));
        return byTitle !== 0 ? byTitle : a.localeCompare(b);
      });
      const entries = [];
      const seen = new Set();
      for (const sessionId of ordered) {
        for (const info of lists.get(sessionId) ?? []) {
          if (info === null || typeof info !== "object" || typeof info.id !== "string") continue;
          const rosterKey = `${sessionId}::${info.id}`;
          if (seen.has(rosterKey)) continue;
          seen.add(rosterKey);
          const created = own.get(rosterKey);
          const cwd = typeof info.cwd === "string" && info.cwd !== ""
            ? info.cwd
            : created?.cwd ?? workingDirectoryOf(sessions?.byId?.[sessionId]);
          entries.push({
            rosterKey,
            sessionId,
            id: info.id,
            key: created?.key ?? `panel:wt:${info.id}`,
            contentId: created?.contentId ?? `wt:${info.id}`,
            info,
            sessionTitle: sessionTitleOf(sessions, sessionId),
            cwd
          });
        }
      }
      for (const [rosterKey, created] of own) {
        if (seen.has(rosterKey) || !sessionIds.includes(created.sessionId)) continue;
        entries.push({
          rosterKey,
          sessionId: created.sessionId,
          id: created.id,
          key: created.key,
          contentId: created.contentId,
          info: undefined,
          sessionTitle: sessionTitleOf(sessions, created.sessionId),
          cwd: created.cwd ?? workingDirectoryOf(sessions?.byId?.[created.sessionId])
        });
      }
      return entries;
    }

    /** Title of a terminal tab: its renamed name, else its shell's name. */
    function terminalTitleOf(entry, fallback) {
      const title = typeof entry?.info?.title === "string" ? entry.info.title.trim() : "";
      return title === "" ? String(fallback) : title;
    }

    /**
     * Own the panel's presentation, the scoped rosters, window holds and the
     * tabs it created.
     *
     * @param {object} ctx - client root context.
     * @param {object} webTerminals - `ctx.webTerminals` (terminal controller client model).
     * @returns {object} controller face used by the panel, the toggle and the shortcut.
     */
    function createTerminalPanelController(ctx, webTerminals) {
      const opened = readStorage(PANEL_STATE_OPEN, false) === true;
      const storedHeight = Number(readStorage(PANEL_STATE_HEIGHT, PANEL_DEFAULT_HEIGHT));
      const ui = createSnapshotStore({
        open: opened,
        height: Number.isFinite(storedHeight) ? Math.min(PANEL_MAX_HEIGHT, Math.max(PANEL_MIN_HEIGHT, storedHeight)) : PANEL_DEFAULT_HEIGHT,
        active: {}
      });
      // The docking surface: one tab tree for the checkout's terminals, as the right sidebar's.
      const dock = new dockkit.DockController();
      dock.setExpanded(true);
      const layout = createSnapshotStore(dock.getSnapshot());
      dock.subscribe(() => layout.set(dock.getSnapshot()));
      const tabs = createSnapshotStore({ entries: [] });
      const own = new Map();
      const watches = new Map();
      const lists = new Map();
      /** Watched Sessions whose first roster frame has arrived. */
      const ready = new Set();
      const holds = new Map();
      /** Terminals the panel asked to close, hidden until their Session roster drops them. */
      const closing = new Map();
      /** Sessions known to have owned a terminal of each checkout path, so a moved Session keeps being watched. */
      const owners = new Map();
      const ownerKey = (path) => {
        const normalized = normalizeFilePath(path);
        return /^[A-Za-z]:\//.test(normalized) ? normalized.toLowerCase() : normalized;
      };
      const storedOwners = readStorage(PANEL_STATE_SESSIONS, []);
      for (const row of Array.isArray(storedOwners) ? storedOwners : []) {
        if (typeof row?.path !== "string" || !Array.isArray(row?.sessionIds)) continue;
        const key = ownerKey(row.path);
        for (const sessionId of row.sessionIds) {
          if (typeof sessionId !== "string") continue;
          const ids = owners.get(key) ?? new Set();
          ids.add(sessionId);
          owners.set(key, ids);
        }
      }
      let scope = [];
      let scopePath;
      let disposed = false;

      const rememberOwner = (path, sessionId) => {
        if (typeof path !== "string" || path === "" || typeof sessionId !== "string" || sessionId === "") return;
        const key = ownerKey(path);
        const ids = owners.get(key) ?? new Set();
        if (ids.has(sessionId)) return;
        ids.add(sessionId);
        owners.set(key, ids);
        writeStorage(PANEL_STATE_SESSIONS, [...owners].map(([storedPath, value]) => ({
          path: storedPath,
          sessionIds: [...value]
        })));
      };
      const rememberedOwners = (path) => owners.get(ownerKey(path)) ?? new Set();

      /**
       * Apply the planner's settle pass, which merges a pane its last tab left. The sidebar's store
       * runs it after every action; the controller leaves it to its embedder.
       */
      const settle = () => {
        // Every pane without a tab is merged away; a split always gets a
        // terminal, so no pane needs to survive empty.
        const ops = dockkit.planSettle(dock.getSnapshot().state);
        const run = dock.run;
        if (ops.length > 0 && typeof run === "function") run.call(dock, ops);
      };
      /**
       * Mirror the roster into the docking tree: a listed terminal without a tab gets one, a tab without
       * its terminal goes. Called after every roster change and a creation.
       * @param {Array<object>} entries - the panel's tabs.
       * @param {string | undefined} revealKey - a tab to focus and seat in a pane on arrival.
       * @param {string | undefined} [paneId] - the pane a revealed tab lands in.
       */
      const syncLayout = (entries, revealKey, paneId) => {
        const state = dock.getSnapshot().state;
        const present = new Set(Object.values(state.tabs).map((tab) => tab.contentId));
        for (const entry of entries) {
          if (present.has(entry.rosterKey)) continue;
          dock.openContent({
            contentId: entry.rosterKey, kind: "terminal", title: entry.rosterKey,
            ...(entry.rosterKey === revealKey ? { paneId, openMode: "foreground" } : { openMode: "background-lazy" })
          });
        }
        const closing = Object.values(state.tabs)
          .filter((tab) => !entries.some((entry) => entry.rosterKey === tab.contentId));
        if (closing.length > 0) {
          const applyOp = dockkit.applyOp;
          const run = dock.run;
          if (typeof applyOp === "function" && typeof run === "function") {
            // Close and settle in one dockkit commit: the pane a close empties
            // must never render its empty-pane strip (and add button) on the way
            // to being merged.
            const ops = closing.map((tab) => ({ type: "closeTab", tabId: tab.id }));
            let next = dock.getSnapshot().state;
            for (const op of ops) next = applyOp(next, op).state;
            const settleOps = dockkit.planSettle(next);
            run.call(dock, [...ops, ...settleOps]);
          } else {
            for (const tab of closing) dock.closeTab(tab.id);
          }
        }
        settle();
      };
      /** Roster entries of the watched Sessions whose own launch directory is the shown checkout. */
      const entriesInScope = () => {
        const entries = rosterEntries([...watches.keys()], lists, own, ctx.sessions.list.getSnapshot());
        return entries.filter((entry) => !closing.has(entry.rosterKey)
          && (scopePath === undefined || (typeof entry.cwd === "string" && samePath(entry.cwd, scopePath))));
      };
      const publish = (revealKey, paneId) => {
        if (disposed) return;
        const entries = entriesInScope();
        if (scopePath !== undefined) {
          for (const entry of entries) rememberOwner(scopePath, entry.sessionId);
        }
        tabs.set({ entries });
        syncLayout(entries, revealKey, paneId);
      };

      /** Create a terminal in the shown checkout and reveal its tab, optionally in a specific pane. */
      const createInScope = (sessionId, shellPath, paneId) => {
        const suffix = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
        const contentId = `worktree-panel:new-${suffix}`;
        const key = `panel:${contentId}`;
        const cwd = scopePath ?? workingDirectoryOf(ctx.sessions.list.getSnapshot()?.byId?.[sessionId]);
        // view() mints the Host identity and saves the binding at once; the
        // process starts on the pane's first mount.
        const model = webTerminals.view(sessionId, key, contentId, undefined, shellPath);
        const rosterKey = `${sessionId}::${model.id}`;
        own.set(rosterKey, { rosterKey, sessionId, id: model.id, key, contentId, info: undefined, cwd });
        rememberOwner(scopePath, sessionId);
        ui.set((state) => ({ ...state, active: { [rosterKey]: true } }));
        publish(rosterKey, paneId);
      };

      /** Whether every watched Session has delivered at least one roster frame. */
      const scopeRosterReady = () => watches.size > 0 && [...watches.keys()].every((id) => ready.has(id));

      /**
       * An open panel on a checkout with no terminals creates one, in the
       * on-screen Session, once its rosters have arrived.
       */
      const ensureOpenTerminal = () => {
        if (disposed || !ui.getSnapshot().open || scopePath === undefined) return;
        if (!scopeRosterReady() || entriesInScope().length > 0) return;
        const sessionId = currentSessionIdOf(ctx.sessions.list.getSnapshot());
        if (sessionId === undefined) return;
        createInScope(sessionId, undefined, undefined);
      };

      const setOpen = (open) => {
        if (ui.getSnapshot().open === open) return;
        writeStorage(PANEL_STATE_OPEN, open);
        ui.set((state) => ({ ...state, open }));
        if (open) ensureOpenTerminal();
      };

      const releaseHold = (release) => {
        if (release !== undefined) release();
      };

      /** Hold every running scoped terminal so idle reclamation spares the panel's terminals. */
      const syncHolds = () => {
        const wanted = new Map();
        if (!holding) {
          for (const release of holds.values()) releaseHold(release);
          holds.clear();
          return;
        }
        for (const entry of entriesInScope()) {
          if (entry.info?.state === "running") wanted.set(entry.rosterKey, { sessionId: entry.sessionId, id: entry.id });
        }
        for (const [rosterKey, release] of holds) {
          if (!wanted.has(rosterKey)) {
            holds.delete(rosterKey);
            releaseHold(release);
          }
        }
        for (const [rosterKey, target] of wanted) {
          if (holds.has(rosterKey)) continue;
          holds.set(rosterKey, openHold(target.sessionId, target.id));
        }
      };

      /** One reconnecting window hold, like the sidebar's own retention. */
      const openHold = (sessionId, id) => {
        const stream = ctx.remote.$stream({
          name: `Worktree terminal hold ${id}`,
          open: (signal) => ctx.remote.terminal.retain(sessionId, id, signal),
          ended: () => new Error("Terminal hold ended")
        });
        const done = (async () => {
          try {
            for await (const item of stream) item.accept();
          } catch (error) {
            // A closed or unavailable terminal ends its hold; the roster drives the next one.
            ctx.logger?.warn?.("Worktree terminal hold failed", error);
          }
        })();
        return () => {
          void stream.dispose().then(() => done);
        };
      };

      /**
       * Watch the rosters of these Sessions (and of Sessions remembered for
       * having owned terminals in this checkout) and release the others.
       * @param {string[]} sessionIds - Sessions working in or accounted to the scope; empty without a scope.
       * @param {boolean} [hold] - hold running terminals against idle reclamation while the panel shows.
       * @param {string} [path] - the checkout whose own terminal launch directory is shown.
       */
      let holding = false;
      const setScope = (sessionIds, hold = false, path) => {
        holding = hold;
        scope = [...new Set(sessionIds)];
        scopePath = typeof path === "string" && path !== "" ? path : undefined;
        const next = new Set(scope);
        for (const sessionId of scopePath === undefined ? [] : rememberedOwners(scopePath)) {
          if (ctx.sessions.list.getSnapshot()?.byId?.[sessionId] !== undefined) next.add(sessionId);
        }
        for (const [sessionId, release] of watches) {
          if (next.has(sessionId)) continue;
          release();
          watches.delete(sessionId);
          lists.delete(sessionId);
          ready.delete(sessionId);
        }
        for (const sessionId of next) {
          if (watches.has(sessionId)) continue;
          watches.set(sessionId, webTerminals.watch(sessionId, (terminals) => {
            ready.add(sessionId);
            const hadEntries = entriesInScope().length > 0;
            lists.set(sessionId, terminals);
            for (const [rosterKey, target] of closing) {
              if (target.sessionId !== sessionId) continue;
              if (!terminals.some((info) => info?.id === target.id)) closing.delete(rosterKey);
            }
            syncHolds();
            publish();
            if (hadEntries && entriesInScope().length === 0) {
              // The last terminal left without this panel asking to close it
              // (closed in the sidebar or ended with its Session): close the panel.
              setOpen(false);
              return;
            }
            ensureOpenTerminal();
          }));
        }
        syncHolds();
        publish();
        ensureOpenTerminal();
      };

      /** Running terminals of the scope, for the toggle's count. */
      const runningCount = () => entriesInScope()
        .filter((entry) => entry.info === undefined || entry.info.state === "running").length;

      return {
        ui,
        tabs,
        setScope,
        runningCount,
        toggle() {
          setOpen(!ui.getSnapshot().open);
        },
        isOpen() {
          return ui.getSnapshot().open;
        },
        setHeight(height) {
          const clamped = Math.min(PANEL_MAX_HEIGHT, Math.max(PANEL_MIN_HEIGHT, height));
          writeStorage(PANEL_STATE_HEIGHT, clamped);
          ui.set((state) => (state.height === clamped ? state : { ...state, height: clamped }));
        },
        isActive(rosterKey) {
          return ui.getSnapshot().active[rosterKey] === true;
        },
        setActive(rosterKey) {
          ui.set((state) => ({ ...state, active: { [rosterKey]: true } }));
        },
        dock,
        /** Latest docking snapshot, for the surface. */
        layout,
        settle,
        syncLayout,
        /** Split a pane and start a terminal in the new pane. */
        splitPane(paneId) {
          const before = new Set(dockkit.dockPaneIds(dock.getSnapshot().state));
          const split = dock.splitPane(paneId);
          const added = dockkit.dockPaneIds(dock.getSnapshot().state).find((id) => !before.has(id));
          const sessionId = currentSessionIdOf(ctx.sessions.list.getSnapshot());
          if (split && added !== undefined && sessionId !== undefined) {
            createInScope(sessionId, undefined, added);
          } else {
            settle();
          }
          return split;
        },
        /** A tab landed in a pane; kept for the surface's intent contract. */
        touchPane() {},
        /**
         * Start a new terminal owned by the on-screen Session and select its tab.
         * @param {string} sessionId - owning Session; its live working directory is the shown checkout.
         * @param {string | undefined} shellPath - chosen shell, or the remembered one.
         */
        createTerminal(sessionId, shellPath, paneId) {
          createInScope(sessionId, shellPath, paneId);
        },
        /**
         * Close a tab and request its process end. The tab leaves immediately;
         * the Host roster may still list the terminal until it finishes closing.
         * @param {object} entry - the tab.
         */
        closeTerminal(entry) {
          own.delete(entry.rosterKey);
          closing.set(entry.rosterKey, { sessionId: entry.sessionId, id: entry.id });
          webTerminals.close(entry.sessionId, entry.key, entry.contentId, entry.id);
          publish();
          if (entriesInScope().length === 0) setOpen(false);
        },
        /**
         * Close the active tab of the focused pane.
         * @returns whether a panel terminal was closed.
         */
        closeActiveTerminal() {
          const state = dock.getSnapshot().state;
          const pane = state.nodes[state.activePaneId];
          const tabId = pane?.kind === "pane" ? pane.activeTabId : undefined;
          const contentId = tabId === undefined ? undefined : state.tabs[tabId]?.contentId;
          const entry = tabs.getSnapshot().entries.find((item) => item.rosterKey === contentId);
          if (entry === undefined) return false;
          this.closeTerminal(entry);
          return true;
        },
        /**
         * Focus the previous or next docked pane in layout order.
         * @param {-1 | 1} direction - -1 toward the left, 1 toward the right.
         * @returns whether focus moved to another pane.
         */
        focusRelativePane(direction) {
          const state = dock.getSnapshot().state;
          const panes = typeof dockkit.dockPaneIds === "function" ? dockkit.dockPaneIds(state) : [];
          const index = panes.indexOf(state.activePaneId);
          const target = index < 0 ? undefined : panes[index + direction];
          if (target === undefined) return false;
          dock.focusPane(target);
          return true;
        },
        /** Release every watcher, hold and created view on plugin unload; Host processes stay alive. */
        dispose() {
          disposed = true;
          for (const release of watches.values()) release();
          watches.clear();
          for (const release of holds.values()) releaseHold(release);
          holds.clear();
          for (const created of own.values()) {
            try {
              webTerminals.view(created.sessionId, created.key, created.contentId, created.id).dispose();
            } catch {
              // A view the terminal service already dropped needs no disposal.
            }
          }
          own.clear();
        }
      };
    }

    /** Whether an element sits inside the open terminal panel. */
    function terminalPanelContains(target) {
      return target !== null && target !== undefined && typeof target.closest === "function"
        && target.closest('[data-worktree-terminals="open"]') !== null;
    }

    /** Focus the active terminal's input once the panel has rendered. */
    function focusTerminalPanelInput() {
      if (typeof document === "undefined") return;
      const focus = () => {
        const input = document.querySelector('[data-worktree-terminals="open"] [data-dockkit-pane-active] [data-terminal-input]');
        if (input !== null && typeof input.focus === "function") input.focus();
      };
      if (typeof requestAnimationFrame === "function") requestAnimationFrame(focus);
      else setTimeout(focus, 0);
    }

    /**
     * Install the panel's local keyboard layer.
     *
     * DSH already gives Mod+N, Mod+W and Mod+\ to its own session.new,
     * page.close and pane.split commands, and the public register() API
     * rejects overlapping defaults. Intercept those raw gestures before the
     * window registry resolves its command, but only while focus is inside
     * the open terminal panel; otherwise delegate unchanged. Control+H/L are
     * unclaimed, so the native bridge does not intercept them; a capture-phase
     * listener takes them before xterm can consume them as control input.
     *
     * @param {object} ctx - Client context with the shortcuts and sessions services.
     * @param {object} panel - The terminal panel controller.
     * @returns {() => void} disposer restoring the registry and listener.
     */
    function installPanelKeyboard(ctx, panel) {
      const shortcuts = ctx.shortcuts;
      const registry = shortcuts?.registry;
      const platform = shortcuts?.platform;
      const canListen = typeof window !== "undefined" && typeof window.addEventListener === "function";
      const dispatchable = typeof registry?.dispatch === "function";
      if (typeof platform !== "string" || (!canListen && !dispatchable)) return () => {};

      const panelFocused = (context) => {
        if (!panel.isOpen() || context === null || typeof context !== "object" || context.modal !== null) return false;
        if (context.region === "editable") return false;
        return terminalPanelContains(context.target);
      };

      const run = (action) => {
        const state = panel.dock.getSnapshot().state;
        const paneId = state.activePaneId;
        if (action === "split") {
          if (panel.splitPane(paneId)) focusTerminalPanelInput();
        } else if (action === "newTerminal") {
          const sessionId = currentSessionIdOf(ctx.sessions.list.getSnapshot());
          if (sessionId !== undefined) {
            panel.createTerminal(sessionId, undefined, paneId);
            focusTerminalPanelInput();
          }
        } else if (action === "closeTab") {
          if (panel.closeActiveTerminal()) focusTerminalPanelInput();
        } else if (action === "focusLeft" || action === "focusRight") {
          if (panel.focusRelativePane(action === "focusLeft" ? -1 : 1)) focusTerminalPanelInput();
        }
      };

      const handle = (gesture, context, consume) => {
        if (gesture.defaultPrevented || gesture.composing) return undefined;
        const action = panelShortcutAction(gesture, platform);
        if (action === undefined || !panelFocused(context)) return undefined;
        consume();
        if (!gesture.repeat) run(action);
        return action;
      };

      const keyGesture = (event) => ({
        code: event.code,
        control: event.ctrlKey === true,
        alt: event.altKey === true,
        shift: event.shiftKey === true,
        meta: event.metaKey === true,
        repeat: event.repeat === true,
        composing: event.isComposing === true || event.keyCode === 229,
        defaultPrevented: event.defaultPrevented === true
      });
      const onKeyDown = (event) => {
        if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
        const target = event.target ?? (typeof document === "undefined" ? null : document.activeElement);
        const region = typeof target?.closest === "function" && target.closest(".xterm") !== null ? "terminal"
          : typeof target?.closest === "function" && target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]') !== null ? "editable"
            : "page";
        const action = handle(keyGesture(event), { target, region, modal: null }, () => {
          event.preventDefault();
          event.stopPropagation();
        });
        if (action !== undefined) event.stopImmediatePropagation?.();
      };
      if (canListen) window.addEventListener("keydown", onKeyDown, true);

      const original = registry?.dispatch;
      const own = dispatchable && Object.prototype.hasOwnProperty.call(registry, "dispatch");
      let dispatch;
      if (dispatchable) {
        dispatch = function (gesture, context, consume) {
          const action = handle(gesture, context, consume);
          if (action !== undefined) return { status: "handled", commandId: PANEL_SHORTCUT_ACTIONS[action] };
          return original.call(registry, gesture, context, consume);
        };
        registry.dispatch = dispatch;
      }

      return () => {
        if (canListen) window.removeEventListener("keydown", onKeyDown, true);
        if (dispatch !== undefined && registry.dispatch === dispatch) {
          if (own) registry.dispatch = original;
          else delete registry.dispatch;
        }
      };
    }

    /** Panel styles: theme tokens only, mirroring the right sidebar's dockkit strip and the frame's resize handle. */
    const PANEL_CSS = `
.dshwt-panel { position: relative; display: flex; flex-direction: column; height: var(--dshwt-height); min-height: 0; overflow: hidden; background: var(--dsw-alias-bg-base); border-top: 0.5px solid var(--dsw-alias-border-l3); box-sizing: border-box; color: var(--dsw-alias-label-primary); font-size: 13px; }
.dshwt-panel[hidden] { display: none; }
/* The frame's handle: a transparent 8px band centred on the border, no hover state. */
.dshwt-resize { position: absolute; right: 0; left: 0; top: -4px; z-index: 2; height: 8px; cursor: row-resize; touch-action: none; user-select: none; background: transparent; }
/* The docking surface fills the body; dockkit draws the strips, chips, dividers and controls. */
.dshwt-dock { display: flex; flex: 1; flex-direction: column; min-width: 0; min-height: 0; }
.dshwt-dock > * { flex: 1; min-height: 0; }
/* dockkit's strip insets its row 10px from the top and the first chip, but only 6px from the end
   edge (it expects the last control's glyph, not its box, to land 12px in). The panel's chrome
   ends in a 28px close square, so its box needs the same 10px as the top: add the missing 4px.
   The strip's 4px gaps before and inside the chrome tighten to 2px: the head's end controls
   sit close, each a distinct square. */
.dshwt-dock [data-dockkit-strip-chrome] { gap: 2px; margin-inline-end: 4px; }
.dshwt-dock [data-dockkit-split-control] + [data-dockkit-strip-chrome] { margin-inline-start: -2px; }
/* dockkit marks every strip a window drag region for surfaces pinned at the window's top edge.
   This panel hangs from the bottom, so dragging its head must not move the window, and a
   double-click on it must not zoom; its own resize handle owns the top edge. Outranks the host's
   'html[data-platform=darwin] [data-window-drag]' by one attribute. */
html .dshwt-dock [data-dockkit-strip] { -webkit-app-region: no-drag; }
.dshwt-chipTitle { display: inline-flex; gap: 5px; align-items: center; min-width: 0; }
.dshwt-chipSession { color: var(--dsw-alias-label-tertiary); }
.dshwt-chipName { overflow: hidden; text-overflow: ellipsis; }
.dshwt-tabInput { width: 120px; height: 22px; padding: 0 6px; border: 1px solid var(--dsw-alias-state-business-primary); border-radius: var(--dsw-radius-sm); background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; }
/* The header's chrome: the shared compact ghost Button as a 28px rounded square — the height of the
    host topbar's utility seats, so the toggle stands level with its neighbours — with the glyph centered
    (16px in the topbar utilities, 14px/15px in the right sidebar's strip). The toggle is a square only
    while no terminal runs; with a count it keeps the height and widens for the digits, as the Session
    panel toggle's count does: the glyph keeps its 6px side inset and the count closes the pill. */
.dshwt-square { flex: none; gap: 0; padding: 0; color: var(--dsw-alias-label-secondary); }
.dshwt-square { width: 28px; min-width: 28px; height: 28px; justify-content: center; border-radius: var(--dsw-radius-sm); }
.dshwt-square:has(.dshwt-count) { width: auto; padding-inline: 6px 9px; }
.dshwt-glyph { display: inline-flex; align-items: center; justify-content: center; line-height: 0; }
/* The running-terminal count after the glyph, as the Session panel toggle's count: tabular digits at 12px. */
.dshwt-count { display: inline-flex; align-items: center; padding-inline-start: 2px; font-size: 12px; font-weight: 500; font-variant-numeric: tabular-nums; }
.dshwt-pane { display: flex; flex: 1; flex-direction: column; box-sizing: border-box; height: 100%; min-height: 0; color: var(--dsw-alias-label-primary); font-size: 13px; }
.dshwt-screen { flex: 1; min-height: 0; min-width: 0; overflow: hidden; padding: 4px 8px 8px; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); isolation: isolate; }
.dshwt-screen .xterm { height: 100%; }
/* xterm's own stylesheet paints its viewport #000; the panel shows the page ground instead. */
.dshwt-screen .xterm .xterm-viewport { background-color: transparent !important; }
.dshwt-screen .xterm .xterm-scrollable-element { background-color: var(--dsw-alias-bg-base); }
/* xterm draws its scroll shadows in #000 and offers native scrollbars; the panel shows none. */
.dshwt-screen { --vscode-scrollbar-shadow: transparent; }
.dshwt-screen .xterm .xterm-scrollable-element > .shadow,
.dshwt-screen .xterm > .shadow { display: none !important; }
.dshwt-screen .xterm .xterm-scrollable-element,
.dshwt-screen .xterm .xterm-viewport { scrollbar-width: none; }
.dshwt-screen .xterm .xterm-scrollable-element::-webkit-scrollbar,
.dshwt-screen .xterm .xterm-viewport::-webkit-scrollbar { display: none; }
.dshwt-status { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 4px 12px; background: var(--dsw-alias-bg-l2); color: var(--dsw-alias-label-secondary); font-size: 12px; }
.dshwt-error { margin: 0; padding: 8px 12px; overflow-wrap: anywhere; color: var(--dsw-alias-state-error-primary); background: var(--dsw-alias-bg-l2); }
.dshwt-empty { display: flex; flex: 1; flex-direction: column; align-items: center; justify-content: center; gap: 14px; min-height: 0; padding: 20px; color: var(--dsw-alias-label-secondary); text-align: center; }
.dshwt-emptyMessage { margin: 0; line-height: 1.6; }
.dshwt-handBack { position: relative; z-index: 1; flex: none; height: 0; }
.dshwt-handBackAction { position: absolute; top: 6px; right: 14px; background: var(--dsw-alias-button-floating-fill); box-shadow: var(--dsh-elevation-soft); }
/* The panel shows: the toggle rests in the fill a hidden panel's entry takes on hover, and takes the pressed fill on hover itself. */
.dshwt-toggle[aria-pressed='true'] { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-hover); }
@media (hover: hover) {
  .dshwt-toggle[aria-pressed='true']:hover:not(:disabled) { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-active); }
}
/* Cursor colors depend on its cell, so they must not update xterm's shared ANSI theme. */
.dshwt-screen .xterm-cursor { opacity: 1; }
.dshwt-screen .xterm .xterm-rows .xterm-cursor.xterm-cursor-block { background-color: var(--terminal-cursor); color: var(--terminal-cursor-accent); }
.dshwt-screen .xterm .xterm-rows .xterm-cursor.xterm-cursor-block:not(.xterm-cursor-blink) { background-color: var(--terminal-cursor) !important; color: var(--terminal-cursor-accent) !important; }
.dshwt-screen .xterm .xterm-rows .xterm-cursor.xterm-cursor-outline { outline-color: var(--terminal-cursor); }
.dshwt-screen .xterm .xterm-rows .xterm-cursor.xterm-cursor-bar { box-shadow: 1px 0 0 var(--terminal-cursor) inset; }
.dshwt-screen .xterm .xterm-rows .xterm-cursor.xterm-cursor-underline { border-bottom-color: var(--terminal-cursor); }
.dshwt-screen .xterm .xterm-rows.xterm-focus .xterm-cursor.xterm-cursor-block.xterm-cursor-blink { animation: dshwt-cursor-blink 1s step-end infinite; }
@keyframes dshwt-cursor-blink { 0% { background-color: var(--terminal-cursor); color: var(--terminal-cursor-accent); } 50% { background-color: var(--terminal-cursor-cell-background); color: var(--terminal-cursor-cell-foreground); } }
`;

    // --- xterm screen (ported from the official sidebar terminal body) ---

    let xtermChunk = null;
    let removeXtermStyle;
    /** Load the package-local xterm chunk once and install its stylesheet. */
    function loadXterm() {
      if (xtermChunk === null) {
        xtermChunk = require.async("./client.xterm.js").then((module) => {
          removeXtermStyle?.();
          removeXtermStyle = injectStyle("dsh-worktree-xterm", module.xtermCss);
          return module;
        }).catch((error) => {
          xtermChunk = null;
          throw error;
        });
      }
      return xtermChunk;
    }

    /**
     * xterm.js reports the person's input and terminal-protocol replies through
     * the same data event, so input that follows a person's gesture within this
     * window counts as typed; IME commits arrive in a later task. Scrolling is
     * not a gesture: xterm turns the wheel into arrow keys on the alternate
     * screen, and reading must not take over.
     */
    const TYPED_INPUT_WINDOW_MS = 250;
    const INPUT_GESTURES = ["keydown", "beforeinput", "paste", "compositionend", "drop", "mousedown", "touchstart"];
    /** Focus-in and focus-out reports (DECSET 1004) that xterm.js sends when a click focuses the screen. */
    const FOCUS_REPORTS = new Set(["\x1b[I", "\x1b[O"]);
    /** Built-in terminal stack placed after the user's normalized list. */
    const TERMINAL_FONT_STACK = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

    function terminalFontFamily(list) {
      return list === "" ? TERMINAL_FONT_STACK : `${list}, ${TERMINAL_FONT_STACK}`;
    }

    function fitScreen(xterm, fit, state, model) {
      const dimensions = fit.proposeDimensions();
      const environment = state.environment;
      if (dimensions === undefined || environment === undefined) return;
      const cols = Math.min(dimensions.cols, environment.maxCols);
      const rows = Math.min(dimensions.rows, environment.maxRows);
      if (cols < 2 || rows < 1) return;
      xterm.resize(cols, rows);
      model.resize(cols, rows);
    }

    const ANSI_KEYS = ["black", "red", "green", "yellow", "blue", "magenta", "cyan", "white", "brightBlack", "brightRed", "brightGreen", "brightYellow", "brightBlue", "brightMagenta", "brightCyan", "brightWhite"];
    const SPECIAL_KEYS = ["foreground", "background", "cursor"];

    /** DSH defaults and application OSC colors for one xterm screen. */
    class TerminalTheme {
      constructor(terminal) {
        this.terminal = terminal;
        this.defaults = {};
        this.indexed = new Map();
        this.special = new Map();
        const observe = (code, change) => terminal.parser.registerOscHandler(code, (data) => { change(data); return false; });
        this.subscriptions = [
          observe(4, (data) => {
            const parts = data.split(";");
            for (let i = 0; i + 1 < parts.length; i += 2) {
              const index = colorIndex(parts[i]);
              const color = oscColor(parts[i + 1]);
              if (index !== undefined && color !== undefined) this.indexed.set(index, color);
            }
          }),
          observe(104, (data) => {
            if (data === "") this.indexed.clear();
            else for (const part of data.split(";")) {
              const index = colorIndex(part);
              if (index !== undefined) this.indexed.delete(index);
            }
            this.apply();
          }),
          ...SPECIAL_KEYS.flatMap((key, offset) => [
            observe(10 + offset, (data) => {
              for (const [i, part] of data.split(";").entries()) {
                const target = SPECIAL_KEYS[offset + i];
                const color = oscColor(part);
                if (target !== undefined && color !== undefined) this.special.set(target, color);
              }
            }),
            observe(110 + offset, () => { this.special.delete(key); this.apply(); })
          ])
        ];
      }

      update(background, foreground) {
        if (this.defaults.background === background && this.defaults.foreground === foreground) return;
        this.defaults = {
          background, foreground, cursor: foreground, cursorAccent: background,
          selectionBackground: foreground, selectionForeground: background, selectionInactiveBackground: foreground
        };
        this.apply();
      }

      /** Preferred cursor color after the initial DSH update, including OSC 12 overrides. */
      get cursor() {
        return this.special.get("cursor") ?? this.defaults.cursor;
      }

      dispose() {
        for (const subscription of this.subscriptions) subscription.dispose();
      }

      apply() {
        const theme = { ...this.defaults, ...Object.fromEntries(this.special) };
        for (const [index, color] of this.indexed) {
          if (index < ANSI_KEYS.length) theme[ANSI_KEYS[index]] = color;
          else (theme.extendedAnsi ??= [])[index - ANSI_KEYS.length] = color;
        }
        this.terminal.options.theme = theme;
      }
    }

    function colorIndex(value) {
      return /^\d+$/u.test(value) && Number(value) < 256 ? Number(value) : undefined;
    }

    // XParseColor hashes truncate channels; rgb: channels scale. CSS #rgb has different semantics.
    function oscColor(value) {
      const rgb = /^rgb:([\da-f]{1,4})\/([\da-f]{1,4})\/([\da-f]{1,4})$/iu.exec(value);
      let channels;
      if (rgb !== null) {
        channels = rgb.slice(1);
        if (!channels.every((channel) => channel.length === channels[0].length)) return undefined;
      } else {
        if (!/^#(?:[\da-f]{3}){1,4}$/iu.test(value)) return undefined;
        const width = (value.length - 1) / 3;
        channels = [value.slice(1, width + 1), value.slice(width + 1, 2 * width + 1), value.slice(2 * width + 1)];
      }
      return `#${channels.map((channel) => {
        const n = rgb === null
          ? Number.parseInt(channel.padEnd(2, "0").slice(0, 2), 16)
          : Math.round(Number.parseInt(channel, 16) * 255 / (16 ** channel.length - 1));
        return n.toString(16).padStart(2, "0");
      }).join("")}`;
    }

    function colorChannels(color) {
      return color.startsWith("#")
        ? [color.slice(1, 3), color.slice(3, 5), color.slice(5, 7)].map((value) => Number.parseInt(value, 16))
        : color.match(/[\d.]+/gu).map(Number);
    }

    function luminance(color) {
      const [r, g, b] = colorChannels(color).map((channel) => {
        const value = channel / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }

    function opaqueColor(color, background) {
      const channels = colorChannels(color);
      const alpha = channels[3] ?? 1;
      if (alpha === 1) return color;
      const surface = colorChannels(background());
      const rgb = channels.slice(0, 3).map((channel, index) => Math.round(channel * alpha + surface[index] * (1 - alpha)));
      return `rgb(${rgb.join(", ")})`;
    }

    /** Contrast-aware styling for xterm's DOM cursor, independent of its ANSI palette. */
    function observeTerminalCursor(terminal, node, preferredCursor) {
      return terminal.onRender(() => {
        const cursor = node.querySelector(".xterm-cursor");
        if (cursor === null) return;
        // Removing only the cursor marker exposes the cell's rendered colors, including reverse video.
        cursor.classList.remove("xterm-cursor");
        let background;
        let foreground;
        try {
          const style = getComputedStyle(cursor);
          foreground = style.color;
          background = opaqueColor(style.backgroundColor, () => getComputedStyle(node.querySelector(".xterm-scrollable-element")).backgroundColor);
        } finally {
          cursor.classList.add("xterm-cursor");
        }
        const preferred = opaqueColor(preferredCursor(), () => background);
        const backgroundLuminance = luminance(background);
        const preferredLuminance = luminance(preferred);
        // WCAG contrast is 3:1 for the cursor and 4.5:1 for the character inside it.
        const contrast = (Math.max(backgroundLuminance, preferredLuminance) + 0.05) / (Math.min(backgroundLuminance, preferredLuminance) + 0.05);
        const fill = contrast >= 3 ? preferred : backgroundLuminance > 0.179 ? "#000000" : "#ffffff";
        node.style.setProperty("--terminal-cursor", fill);
        node.style.setProperty("--terminal-cursor-accent", luminance(fill) > 0.179 ? "#000000" : "#ffffff");
        node.style.setProperty("--terminal-cursor-cell-background", background);
        node.style.setProperty("--terminal-cursor-cell-foreground", foreground);
      });
    }

    /** The key code xterm.js reports for every key of a composition-aware input method. */
    const COMPOSITION_KEY_CODE = 229;

    /**
     * Deliver text a composition-aware input method commits but the emulator never sends.
     * @param {object} terminal - opened emulator whose commits this observes.
     * @param {HTMLElement} container - element above the emulator's textarea.
     * @returns {{ dispose: () => void }} listener and data-event disposers.
     */
    function observeImeCommits(terminal, container) {
      let disposed = false;
      let forwarding = false;
      let sent = 0;
      let pending = 0;
      let typed;
      const delivered = [];
      const data = terminal.onData((payload) => {
        if (forwarding) return;
        sent += 1;
        if (pending > 0) delivered.push({ at: sent, data: payload });
      });
      const keydown = (event) => {
        typed = event.keyCode === COMPOSITION_KEY_CODE ? sent : undefined;
      };
      const keyup = () => { typed = undefined; };
      const commit = (event) => {
        const mark = typed;
        const text = event.data;
        if (mark === undefined || event.isComposing || event.inputType !== "insertText" || text === null || text === "") return;
        pending += 1;
        setTimeout(() => {
          pending -= 1;
          const handled = delivered.some((entry) => entry.at > mark && entry.data.includes(text));
          if (pending === 0) delivered.length = 0;
          if (disposed || handled) return;
          forwarding = true;
          try { terminal.input(text, true); } finally { forwarding = false; }
        }, 0);
      };
      container.addEventListener("keydown", keydown, { capture: true });
      container.addEventListener("keyup", keyup, { capture: true });
      container.addEventListener("input", commit, { capture: true });
      return {
        dispose: () => {
          disposed = true;
          container.removeEventListener("keydown", keydown, { capture: true });
          container.removeEventListener("keyup", keyup, { capture: true });
          container.removeEventListener("input", commit, { capture: true });
          data.dispose();
        }
      };
    }

    /**
     * One xterm screen bound to a terminal view's render frames.
     * @param {object} props - view state, model, visibility, accessible label, theme and the loaded xterm module.
     * @returns {ReactReactNode} the screen element.
     */
    function TerminalScreen({ state, model, visible, autoFocus, label, theme, libs }) {
      const element = useRef(null);
      const terminal = useRef(undefined);
      const fit = useRef(undefined);
      const colors = useRef(undefined);
      const lastRevision = useRef(0);
      const fontFamily = terminalFontFamily(theme.fontFamilies.terminal);
      const fontSize = theme.fontSizes.terminal;
      const current = useRef({ state, visible, fontFamily, fontSize });
      current.current = { state, visible, fontFamily, fontSize };

      useLayoutEffect(() => {
        const node = element.current;
        if (node === null || libs === null) return undefined;
        const { Terminal, FitAddon } = libs;
        const xterm = new Terminal({
          minimumContrastRatio: 4.5, cursorBlink: true, fontSize: current.current.fontSize, fontFamily: current.current.fontFamily,
          scrollback: current.current.state.environment?.scrollback ?? 0
        });
        const addon = new FitAddon();
        xterm.loadAddon(addon);
        xterm.open(node);
        const palette = new TerminalTheme(xterm);
        colors.current = palette;
        const cursor = observeTerminalCursor(xterm, node, () => palette.cursor);
        xterm.textarea?.setAttribute("aria-label", label);
        const selectAll = () => { xterm.selectAll(); };
        const inputElement = xterm.textarea;
        inputElement?.setAttribute("data-terminal-input", "");
        inputElement?.addEventListener("dsh-terminal-select-all", selectAll);
        terminal.current = xterm;
        fit.current = addon;
        lastRevision.current = 0;
        let gestureAt = Number.NEGATIVE_INFINITY;
        const gesture = () => { gestureAt = performance.now(); };
        for (const type of INPUT_GESTURES) node.addEventListener(type, gesture, { capture: true, passive: true });
        const input = xterm.onData((data) => {
          model.write(data, performance.now() - gestureAt < TYPED_INPUT_WINDOW_MS && !FOCUS_REPORTS.has(data));
        });
        const ime = observeImeCommits(xterm, node);
        const measure = () => {
          if (!current.current.visible || !current.current.state.writable || node.clientWidth === 0 || node.clientHeight === 0) return;
          fitScreen(xterm, addon, current.current.state, model);
        };
        const observer = new ResizeObserver(measure);
        observer.observe(node);
        return () => {
          inputElement?.removeEventListener("dsh-terminal-select-all", selectAll);
          ime.dispose();
          observer.disconnect();
          for (const type of INPUT_GESTURES) node.removeEventListener(type, gesture, { capture: true });
          input.dispose();
          cursor.dispose();
          palette.dispose();
          xterm.dispose();
          terminal.current = undefined;
          fit.current = undefined;
        };
      }, [model, libs]);

      useLayoutEffect(() => {
        if (element.current === null || colors.current === undefined) return;
        const style = getComputedStyle(element.current);
        colors.current.update(style.backgroundColor, style.color);
      }, [theme, model, libs]);

      useLayoutEffect(() => {
        const xterm = terminal.current;
        if (xterm === undefined || xterm.options.fontFamily === fontFamily && xterm.options.fontSize === fontSize) return;
        // xterm remeasures cells on option change; refit so the Host grid follows the new cell size.
        xterm.options.fontFamily = fontFamily;
        xterm.options.fontSize = fontSize;
        const { state: live, visible: shown } = current.current;
        if (shown && live.writable && element.current?.clientWidth && element.current.clientHeight) {
          fitScreen(xterm, fit.current, live, model);
        }
      }, [fontFamily, fontSize, model, libs]);

      useLayoutEffect(() => {
        const xterm = terminal.current;
        const render = state.render;
        if (xterm === undefined || render === undefined || render.revision <= lastRevision.current) return;
        lastRevision.current = render.revision;
        if (render.frame.type === "snapshot") {
          xterm.reset();
          xterm.resize(render.frame.info.cols, render.frame.info.rows);
        }
        xterm.write(render.frame.type === "snapshot" ? render.frame.screen : render.frame.data, () => { model.acknowledge(render.revision); });
      }, [state.render, model, libs]);

      useLayoutEffect(() => {
        const xterm = terminal.current;
        if (xterm === undefined) return;
        xterm.options.disableStdin = !state.writable;
        if (visible && state.writable && element.current?.clientWidth && element.current.clientHeight) {
          fitScreen(xterm, fit.current, state, model);
        } else if (state.info !== undefined && !state.writable) xterm.resize(state.info.cols, state.info.rows);
      }, [visible, state.writable, state.info?.cols, state.info?.rows, model, libs]);

      useEffect(() => {
        terminal.current?.textarea?.setAttribute("aria-label", label);
      }, [label]);

      useEffect(() => {
        if (visible && autoFocus && state.writable) terminal.current?.focus();
      }, [visible, autoFocus, state.writable, libs]);

      return jsx("div", { className: "dshwt-screen", ref: element });
    }

    /** Hand-back of a taken-over Agent terminal: the floating action, its confirmation and its failure notice. */
    function TerminalHandBack({ model, t }) {
      const [confirming, setConfirming] = useState(false);
      const [failure, setFailure] = useState(undefined);
      const requesting = useRef(false);
      const handBack = useCallback(async (confirmed) => {
        if (requesting.current) return;
        requesting.current = true;
        setFailure(undefined);
        try {
          setConfirming(await model.handBack(confirmed) === "needs-confirmation");
        } catch (error) {
          setConfirming(false);
          setFailure(error instanceof Error ? error.message : String(error));
        } finally {
          requesting.current = false;
        }
      }, [model]);
      const request = useCallback(() => { void handBack(false); }, [handBack]);
      const confirm = useCallback(() => { void handBack(true); }, [handBack]);
      const cancel = useCallback(() => { setConfirming(false); }, []);
      return jsxs(Fragment, {
        children: [
          failure !== undefined && jsx("p", { className: "dshwt-error", role: "alert", children: t("panel.failed", { message: failure }) }),
          jsx("div", {
            className: "dshwt-handBack",
            children: jsx(Tooltip, {
              label: t("panel.handBack.hint"), side: "bottom", delayMs: 500, portal: true,
              children: jsx(Button, { variant: "outline", size: "sm", className: "dshwt-handBackAction", onClick: request, children: t("panel.handBack.action") })
            })
          }),
          jsx(Modal, {
            open: confirming, tone: "warning", title: t("panel.handBack.confirmTitle"), description: t("panel.handBack.confirmBody"),
            closeLabel: t("panel.handBack.close"), onClose: cancel,
            footer: jsxs(Fragment, {
              children: [
                jsx(Button, { variant: "outline", "data-modal-autofocus": true, onClick: cancel, children: t("panel.handBack.cancel") }),
                jsx(Button, { variant: "primary", onClick: confirm, children: t("panel.handBack.action") })
              ]
            })
          })
        ]
      });
    }

    /**
     * One terminal of the panel: the model bound to its owning Session, the
     * status line and the xterm screen.
     * @param {object} props - tab entry, model, visibility, theme hook and copy.
     */
    function TerminalPane({ model, visible, autoFocus, onFocus, useTheme, t }) {
      const theme = useTheme((value) => value);
      const state = useSyncExternalStore(model.state.subscribe, model.state.getSnapshot);
      const [libs, setLibs] = useState(null);
      useEffect(() => {
        let alive = true;
        loadXterm().then((module) => { if (alive) setLibs(module); }, (error) => { console.error("Worktree terminal screen failed to load", error); });
        return () => { alive = false; };
      }, []);
      useEffect(() => model.mount(), [model]);
      const connectTerminal = useCallback(() => { model.connect(); }, [model]);
      const refreshTerminal = useCallback(() => { void model.refresh(); }, [model]);
      const newTerminal = jsx(Button, {
        variant: "primary", size: state.issue === "missingTerminal" ? "md" : "sm",
        icon: jsx("span", { className: "dshwt-actionIcon", "aria-hidden": "true", children: jsx(IconPlusOutlineRegular, {}) }),
        onClick: refreshTerminal,
        children: t("panel.new")
      });
      if (state.issue === "missingTerminal") {
        return jsxs("section", { className: "dshwt-pane", "data-worktree-terminal": "", children: [
          jsx("div", { className: "dshwt-empty", children: jsx("p", { className: "dshwt-emptyMessage", role: "alert", children: t("panel.missingTerminal") }) }),
          newTerminal
        ] });
      }
      const error = state.phase === "disconnected" ? undefined : state.issue === undefined ? state.error ?? state.info?.error : t(`panel.${state.issue}`);
      let status;
      if (state.phase === "idle" || state.phase === "loading") status = t("panel.loading");
      else if (state.phase === "creating" || state.phase === "connecting" || state.phase === "disconnected") status = t(`panel.${state.phase}`);
      else if (state.info?.state === "exited") status = t("panel.exited", { code: String(state.info.exitCode ?? "—") });
      else if (state.info?.state === "failed") status = t("panel.failed", { message: state.info.error ?? "" });
      else if (state.phase === "closed") status = t("panel.closed");
      const ended = state.info?.state === "exited" || state.phase === "closed";
      const retry = !ended && (state.phase === "failed" || state.phase === "disconnected");
      const readOnly = state.phase === "connected" && state.info?.state === "running" && !state.writable;
      const returnable = state.phase === "connected" && state.info?.state === "running" && state.info.origin === "agent"
        && state.info.control === "user" && state.info.agentReleased !== true;
      const sandboxMode = state.info?.origin === "agent" ? state.info.sandboxMode : undefined;
      const sandboxHint = sandboxMode === "read-only" ? t("panel.badge.readOnlyHint") : sandboxMode === "workspace-write" ? t("panel.badge.workspaceWriteHint") : undefined;
      return jsxs("section", {
        className: "dshwt-pane", "data-worktree-terminal": "",
        onPointerDown: () => onFocus?.(),
        onFocusCapture: () => onFocus?.(),
        children: [
        (status !== undefined || retry || readOnly || sandboxHint !== undefined) && jsxs("div", { className: "dshwt-status", role: "status", children: [
          status,
          sandboxHint !== undefined && jsx("span", { title: sandboxHint, children: jsx(Tag, { tone: "neutral", children: t("panel.badge.sandbox") }) }),
          readOnly && jsxs(Fragment, { children: [t("panel.readonly"), jsx(Button, { variant: "outline", size: "sm", onClick: connectTerminal, children: t("panel.control") })] }),
          retry && (state.info === undefined
            ? jsx(Button, { variant: "outline", size: "sm", onClick: refreshTerminal, children: t("panel.retry") })
            : jsx(Button, { variant: "outline", size: "sm", onClick: connectTerminal, children: t("panel.reconnect") })),
          ended && newTerminal
        ] }),
        returnable && jsx(TerminalHandBack, { model, t }),
        state.info !== undefined && jsx(TerminalScreen, { state, model, visible, autoFocus, label: state.title ?? t("panel.new"), theme, libs }),
        error !== undefined && jsx("p", { className: "dshwt-error", role: "alert", children: t("panel.failed", { message: error }) })
      ] });
    }

    /**
     * Top divider, as the frame draws its column handles: a transparent 8px band with
     * no hover state; height is a percentage of the viewport.
     */
    function PanelResizeHandle({ height, onResize, label, panelId }) {
      const drag = useRef(undefined);
      const resize = (value) => { onResize(Math.min(PANEL_MAX_HEIGHT, Math.max(PANEL_MIN_HEIGHT, value))); };
      const move = (event) => {
        const start = drag.current;
        if (start?.pointerId !== event.pointerId) return;
        resize(start.height + (start.y - event.clientY) / window.innerHeight * 100);
      };
      const end = (event) => {
        if (drag.current?.pointerId !== event.pointerId) return;
        drag.current = undefined;
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
      };
      return jsx("div", {
        className: "dshwt-resize", role: "separator", tabIndex: 0, "aria-label": label, "aria-orientation": "horizontal",
        "aria-controls": panelId, "aria-valuemin": PANEL_MIN_HEIGHT, "aria-valuemax": PANEL_MAX_HEIGHT, "aria-valuenow": Math.round(height),
        onPointerDown: (event) => {
          if (event.button !== 0 || drag.current !== undefined) return;
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { pointerId: event.pointerId, y: event.clientY, height };
        },
        onPointerMove: move,
        onPointerUp: (event) => { move(event); end(event); },
        onPointerCancel: end,
        onLostPointerCapture: end,
        onKeyDown: (event) => {
          const next = { ArrowUp: height + 5, ArrowDown: height - 5, Home: PANEL_MIN_HEIGHT, End: PANEL_MAX_HEIGHT }[event.key];
          if (next === undefined) return;
          event.preventDefault();
          resize(next);
        }
      });
    }

    /**
     * The bottom panel: one tab per terminal of the current worktree.
     * @param {object} props - framework hooks, copy, and the controller's stores and actions.
     */
    function WorktreeTerminalPanel({ useSessions, useTheme, useUi, useTabs, useWorkspaces, useLayout, t, view, launchShells, selectShell, rename, actions, dock }) {
      const sessions = useSessions((state) => state);
      const workspaces = useWorkspaces((state) => state);
      const ui = useUi((state) => state);
      const tabs = useTabs((state) => state);
      const snapshot = useLayout((state) => state);
      const panelId = useId();
      const currentSessionId = currentSessionIdOf(sessions);
      const scope = worktreeKeyOf(currentSessionId, sessions, workspaces);
      const open = ui.open && scope !== null;
      const scoped = useMemo(() => scopeWatchSessionIds(scope, sessions, workspaces), [scope?.key, sessions, workspaces]);
      const sessionKey = scoped.join("\n");
      useEffect(() => {
        actions.setScope(sessionKey.split("\n").filter(Boolean), open, scope?.path);
      }, [open, sessionKey, scope?.path]);
      const entries = tabs.entries;
      const byKey = useMemo(() => new Map(entries.map((entry) => [entry.rosterKey, entry])), [entries]);
      const state = snapshot.state;
      const dockedTabs = Object.values(state.tabs);

      const [shellMenu, setShellMenu] = useState({ open: false, phase: "idle", items: [], selectedShell: undefined, message: undefined });
      useEffect(() => {
        if (!shellMenu.open || currentSessionId === undefined) return;
        const lifetime = new AbortController();
        launchShells(currentSessionId, lifetime.signal).then((choices) => {
          if (!lifetime.signal.aborted) {
            setShellMenu((current) => ({
              ...current, phase: "ready", selectedShell: choices.selectedShell,
              items: choices.shells.map((shell) => ({ id: shell.path, label: shell.name }))
            }));
          }
        }, (error) => {
          if (!lifetime.signal.aborted) {
            setShellMenu((current) => ({ ...current, phase: "failed", message: error instanceof Error ? error.message : String(error) }));
          }
        });
        return () => { lifetime.abort(); };
      }, [shellMenu.open, currentSessionId, launchShells]);
      const openShellMenu = () => setShellMenu((current) => ({ ...current, open: !current.open, phase: current.open ? current.phase : "loading" }));
      const shellItems = shellMenu.phase === "ready" ? shellMenu.items
        : shellMenu.phase === "loading" ? [{ id: "loading", label: t("panel.shellLoading"), disabled: true }]
          : [{ id: "error", label: t("panel.failed", { message: shellMenu.message ?? "" }), disabled: true }, { id: "retry", label: t("panel.retry") }];

      const createTerminal = useCallback((shellPath, paneId) => {
        if (currentSessionId === undefined) return;
        actions.createTerminal(currentSessionId, shellPath, paneId);
      }, [actions, currentSessionId]);
      const renameTab = useCallback((entry, title) => { rename(entry, title); }, [rename]);

      // The surface's contracts: one body per tab, the chip's title, and the intents over the controller.
      const renderTab = useCallback((tab) => {
        const entry = byKey.get(tab.contentId);
        if (entry === undefined) return null;
        return jsx(TerminalPane, { model: view(entry), visible: true, autoFocus: true, onFocus: () => {}, useTheme, t });
      }, [byKey, view, useTheme, t]);
      const renderTabTitle = useCallback((tab) => {
        const entry = byKey.get(tab.contentId);
        if (entry === undefined) return tab.title;
        return jsx(TerminalTabTitle, { entry, t, onRename: (title) => renameTab(entry, title) });
      }, [byKey, t, renameTab]);
      const closeTerminal = useCallback((tabId) => {
        const entry = byKey.get(state.tabs[tabId]?.contentId);
        if (entry !== undefined) actions.closeTerminal(entry);
        else dock.closeTab(tabId);
      }, [byKey, state, actions, dock]);
      const intents = useMemo(() => ({
        focusTab: (tabId) => dock.focusTab(tabId),
        focusPane: (paneId) => dock.focusPane(paneId),
        splitPane: (paneId) => actions.splitPane(paneId),
        // The strip's add control seats a new terminal in that pane.
        // The strip's add control seats a new terminal in that pane, retiring its guide.
        addTab: (paneId) => createTerminal(undefined, paneId),
        closeTab: closeTerminal,
        duplicateTab: (tabId) => dock.duplicateTab(tabId),
        // No floating panels in this surface: a release clear of it leaves the tab where it was.
        floatTab: () => {},
        unfloatPane: () => {},
        // A terminal arriving in a pane retires that pane's guide.
        placeTab: (tabId, toPaneId, index) => { dock.placeTab(tabId, toPaneId, index); actions.touchPane(toPaneId); actions.settle(); },
        dropTab: (tabId, paneId, zone) => { dock.dropTab(tabId, paneId, zone); actions.touchPane(paneId); actions.settle(); },
        moveFloat: () => {},
        resizeFloat: () => {},
        resizeSplit: (splitId, sizes) => dock.resizeSplit(splitId, sizes)
      }), [dock, createTerminal, closeTerminal, actions]);
      useEffect(() => { actions.settle(); }, [actions, dockedTabs.length, state.nodes && Object.keys(state.nodes).length]);
      const labels = useMemo(() => ({
        emptyPane: t("panel.empty"),
        splitPane: t("panel.split"), splitPaneDisabled: t("panel.splitPaneDisabled"), splitPaneNarrow: t("panel.splitPaneNarrow"),
        closeTab: t("panel.closeTerminal"), addTab: t("panel.new"), dockFloat: t("panel.dock"), closeFloat: t("panel.close"),
        dropZone: { center: t("panel.dropCenter"), top: t("panel.dropTop"), right: t("panel.dropRight"), bottom: t("panel.dropBottom"), left: t("panel.dropLeft") }
      }), [t]);
      const chrome = jsxs(Fragment, { children: [
        jsx(Tooltip, {
          label: t("panel.new"), side: "bottom", delayMs: 500,
          children: jsx(Button, { size: "sm", className: "dshwt-square", "aria-label": t("panel.new"), "data-worktree-terminal-new": "", onClick: () => createTerminal(undefined), children: jsx("span", { className: "dshwt-glyph", children: jsx(IconPlusOutlineRegular, { size: 14 }) }) })
        }),
        jsx(Menu, {
          open: shellMenu.open, portal: true, autoFocus: true, align: "end",
          items: shellItems.length === 0 ? [{ id: "empty", label: t("panel.shellEmpty"), disabled: true }] : shellItems,
          selectedId: shellMenu.phase === "ready" ? shellMenu.selectedShell : undefined,
          onClose: () => setShellMenu((current) => ({ ...current, open: false })),
          onSelect: (id) => {
            if (id === "retry") { setShellMenu((current) => ({ ...current, open: false })); setTimeout(openShellMenu, 0); return; }
            if (id === "error" || id === "empty" || id === "loading") return;
            selectShell(id);
            setShellMenu((current) => ({ ...current, open: false }));
            createTerminal(id);
          },
          anchor: jsx(Tooltip, {
            label: t("panel.shell"), side: "bottom", delayMs: 500,
            children: jsx(Button, { size: "sm", className: "dshwt-square", "aria-label": t("panel.shell"), "aria-haspopup": "menu", "aria-expanded": shellMenu.open, onClick: openShellMenu, children: jsx("span", { className: "dshwt-glyph", children: jsx(IconChevronDownOutlineRegular, { size: 15 }) }) })
          })
        }),
        jsx(Tooltip, {
          label: t("panel.close"), side: "bottom", delayMs: 500,
          children: jsx(Button, { size: "sm", className: "dshwt-square", "aria-label": t("panel.close"), "data-worktree-terminals-close": "", onClick: actions.toggle, children: jsx("span", { className: "dshwt-glyph", children: jsx(IconCloseOutlineRegular, { size: 15 }) }) })
        })
      ] });

      return jsxs("section", {
        id: panelId,
        className: "dshwt-panel",
        style: { "--dshwt-height": `${ui.height}dvh` },
        hidden: !open,
        "aria-label": t("panel.title", { worktree: scope?.label ?? "" }),
        "data-worktree-terminals": open ? "open" : "closed",
        children: open ? [
          jsx(PanelResizeHandle, { key: "resize", height: ui.height, onResize: actions.setHeight, label: t("panel.resize"), panelId }),
          jsx("div", { key: "dock", className: "dshwt-dock", children: open
            ? jsx(dockkit.DockSurface, {
              state, canSplit: snapshot.canSplit, intents, labels, renderTab, renderTabTitle, chrome,
              canAddTab: () => true, canCloseTab: () => true, hideSplitWhenBlocked: true
            })
            : null })
        ] : null
      });
    }

    /** A chip's title: the owning Session and the terminal's name, renamed in place on double-click. */
    function TerminalTabTitle({ entry, t, onRename }) {
      const [editing, setEditing] = useState(false);
      const input = useRef(null);
      const cancelled = useRef(false);
      const title = terminalTitleOf(entry, t("panel.new"));
      useLayoutEffect(() => {
        if (!editing) return;
        input.current?.focus();
        input.current?.select();
      }, [editing]);
      if (editing) {
        return jsx("input", {
          ref: input, className: "dshwt-tabInput", defaultValue: title, maxLength: 120, "aria-label": t("panel.rename"),
          onClick: (event) => event.stopPropagation(),
          onDoubleClick: (event) => event.stopPropagation(),
          onBlur: (event) => {
            setEditing(false);
            const next = event.currentTarget.value.trim();
            if (!cancelled.current && next !== "" && next !== title) onRename(next);
          },
          onKeyDown: (event) => {
            event.stopPropagation();
            if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
            if (event.key === "Escape") { cancelled.current = true; event.currentTarget.blur(); }
            else if (event.key === "Enter") event.currentTarget.blur();
          }
        });
      }
      return jsxs("span", {
        className: "dshwt-chipTitle", title: `${entry.sessionTitle} · ${title}`,
        onDoubleClick: (event) => { event.stopPropagation(); cancelled.current = false; setEditing(true); },
        children: [
          entry.info?.origin === "agent" && entry.info.control === "agent"
            ? jsx("span", { title: t("panel.badge.agentHint"), children: jsx(Tag, { tone: "info", children: t("panel.badge.agent") }) })
            : null,
          jsx("span", { className: "dshwt-chipSession", children: entry.sessionTitle }),
          jsx("span", { className: "dshwt-chipName", children: title })
        ]
      });
    }

    /**
     * Header toggle for the panel, placed last among the Session utilities so
     * it sits beside the right-sidebar toggle. Hidden only for a Session without
     * a scope (no workspace and no working directory).
     * @param {object} props - Session scope, framework hooks, copy and the toggle action.
     */
    function WorktreeTerminalsToggle({ sessionId, useSessions, useWorkspaces, useUi, useTabs, useShortcuts, t, actions }) {
      const sessions = useSessions((state) => state);
      const workspaces = useWorkspaces((state) => state);
      const open = useUi((state) => state.open);
      const entries = useTabs((state) => state.entries);
      const shortcut = useShortcuts((entries) => entries.find((entry) => entry.id === SHORTCUT_ID));
      if (worktreeKeyOf(sessionId, sessions, workspaces) === null) return null;
      // Running terminals of the scope; a creating one counts, an exited one does not.
      const count = entries.filter((entry) => entry.info === undefined || entry.info.state === "running").length;
      return jsx(Tooltip, {
        label: t("panel.toggleHint"), shortcutKeys: shortcut?.keys, side: "bottom", delayMs: 500,
        children: jsx(Button, {
          size: "sm", className: "dshwt-square dshwt-toggle", "aria-label": t("panel.toggle"), "aria-pressed": open,
          "aria-keyshortcuts": shortcut?.aria, "data-worktree-terminals-toggle": open ? "open" : "closed",
          onClick: actions.toggle,
          children: jsxs(Fragment, { children: [
            jsx("span", { className: "dshwt-glyph", children: jsx(IconTerminalOutlineRegular, { size: 16 }) }),
            count > 0 && jsx("span", { className: "dshwt-count", "data-digits": count, children: String(count) })
          ] })
        })
      });
    }

    /**
     * Client plugin body.
     * @param {import('@deepseek-ai/cordis').Context} ctx - client root context.
     */
    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), "worktree: dictionaries");

      const workspaces = ctx.workspaces;
      const uiWorkspace = ctx.uiWorkspace;
      const connection = ctx.connection;
      const t = ctx.locale.bind(NS);

      patchWorkspaceSnapshot(workspaces);
      const disposeSidebarDeletePatch = patchSidebarDeleteFlow(ctx, connection, t);
      ctx.effect(() => disposeSidebarDeletePatch, "worktree: sidebar delete patch");

      const injected = () => ({
        createWorktree: async (name, root, branch, signal) => {
          const args = { name, ...(root ? { root } : {}), ...(branch ? { branch } : {}) };
          const result = await connection.rpc.call(
            "/api",
            "worktree/create",
            { args },
            signal
          );
          if (!result.ok) {
            throw new Error(result.error?.message ?? "worktree creation failed");
          }
          return result.value;
        },
        branchExists: async (branch, root) => {
          const result = await connection.rpc.call(
            "/api",
            "worktree/branchExists",
            { args: { branch, root } }
          );
          if (!result.ok) {
            throw new Error(result.error?.message ?? "branch existence check failed");
          }
          return result.value;
        },
        listWorktrees: async (root, signal) => {
          const result = await connection.rpc.call(
            "/api",
            "worktree/list",
            { args: { root } },
            signal
          );
          if (!result.ok) {
            throw new Error(result.error?.message ?? "worktree listing failed");
          }
          return result.value;
        },
        pickDirectory: () => {
          // dsh 0.2 moved directory picking off the Workspace controller and
          // onto the ui-workspace capability. Keep the failure explicit so the
          // worktree modal's existing error surface can report it.
          if (typeof uiWorkspace?.pickDirectory !== "function") {
            return Promise.reject(new Error("directory picking is unavailable in this dsh runtime"));
          }
          return uiWorkspace.pickDirectory();
        },
        createWorkspace: (input) => workspaces.create(input),
        archiveSession: (sessionId) => workspaces.archiveSession(sessionId)
      });

      // Shadow the hero workspace picker so we can add the Worktree chip right
      // after the workspace selector while keeping workspace selection working.
      ctx.slots.inject("conversation.hero.workspace", () =>
        ctx.slots.register(
          {
            name: "conversation.hero.workspace",
            priority: -1,
            locale: NS,
            inject: injected
          },
          WorkspacePicker
        )
      );

      // Worktree terminal panel: the bottom seat, the header toggle and the
      // shortcut share one controller, so the panel survives Session switches.
      const panel = createTerminalPanelController(ctx, ctx.webTerminals);
      ctx.effect(() => {
        removeXtermStyle = undefined;
        const removePanelStyle = injectStyle("dsh-worktree-terminal-panel", PANEL_CSS);
        const releasePanelKeyboard = installPanelKeyboard(ctx, panel);
        return () => {
          releasePanelKeyboard();
          removeXtermStyle?.();
          removeXtermStyle = undefined;
          removePanelStyle();
          panel.dispose();
        };
      }, "worktree: terminal panel");
      const panelHooks = () => ({
        ui: panel.ui,
        tabs: panel.tabs,
        layout: panel.layout,
        workspaces: ctx.workspaces.list,
        shortcuts: ctx.shortcuts?.catalog
      });
      const panelActions = {
        toggle: () => panel.toggle(),
        setHeight: (height) => panel.setHeight(height),
        setActive: (rosterKey) => panel.setActive(rosterKey),
        setScope: (sessionIds, hold, path) => panel.setScope(sessionIds, hold, path),
        settle: () => panel.settle(),
        splitPane: (paneId) => panel.splitPane(paneId),
        touchPane: (paneId) => panel.touchPane(paneId),
        createTerminal: (sessionId, shellPath, paneId) => panel.createTerminal(sessionId, shellPath, paneId),
        closeTerminal: (entry) => panel.closeTerminal(entry)
      };
      ctx.slots.inject("shell.bottom", () =>
        ctx.slots.register(
          {
            name: "shell.bottom",
            locale: NS,
            inject: () => ({
              hooks: panelHooks(),
              dock: panel.dock,
              view: (entry) => ctx.webTerminals.view(entry.sessionId, entry.key, entry.contentId, entry.id),
              launchShells: (sessionId, signal) => ctx.webTerminals.launchShells(sessionId, signal),
              selectShell: (path) => ctx.webTerminals.selectShell(path),
              rename: (entry, title) => { void ctx.webTerminals.view(entry.sessionId, entry.key, entry.contentId, entry.id).rename(title) },
              actions: panelActions
            })
          },
          WorktreeTerminalPanel
        )
      );
      ctx.slots.inject("conversation.session.header.utilities", () =>
        ctx.slots.register(
          {
            name: "conversation.session.header.utilities",
            id: "worktree-terminals",
            order: HEADER_UTILITIES_ORDER,
            locale: NS,
            inject: () => ({ hooks: panelHooks(), actions: { toggle: () => panel.toggle() } })
          },
          WorktreeTerminalsToggle
        )
      );
      ctx.effect(() => ctx.shortcuts?.register({
        id: SHORTCUT_ID,
        label: () => ctx.locale.bind(NS)("panel.toggle"),
        aliases: ["worktree terminals"],
        defaults: {
          // Never bind primary or primary+alt Backquote on macOS: the first is
          // reserved for cycling windows and the second reports as a Dead key,
          // which DSH ignores. Control+Shift+Backquote is the free, live chord.
          "desktop:macos": { code: "Backquote", modifiers: ["control", "shift"] },
          "desktop:windows": { code: "Backquote", modifiers: ["primary", "shift"] },
          "desktop:linux": { code: "Backquote", modifiers: ["primary", "shift"] },
          "web:macos": { code: "Backquote", modifiers: ["primary", "alt"] },
          "web:windows": { code: "Backquote", modifiers: ["primary", "shift"] }
        },
        regions: ["page", "editable", "terminal"],
        modals: [],
        resolve: (context) => {
          const sessions = ctx.sessions.list.getSnapshot();
          const scope = worktreeKeyOf(currentSessionIdOf(sessions), sessions, ctx.workspaces.list.getSnapshot());
          if (scope === null) return { status: "blocked", reason: ctx.locale.bind(NS)("panel.shortcutNoWorktree") };
          const focused = terminalPanelContains(context?.target);
          return { status: "handled", run: () => {
            // An open panel without focus is brought forward instead of closed.
            if (!panel.isOpen() || focused) panel.toggle();
            if (panel.isOpen()) focusTerminalPanelInput();
          } };
        }
      }), "worktree: terminal panel shortcut");
    }

    exports.apply = apply;
    exports.inject = inject;

    // Internal test surface. Not part of the public plugin API; used only by
    // the Node test suite to exercise pure browser-side helpers in isolation.
    exports.__test = {
      pathBasename,
      worktreePathInfo,
      isWorktreePath,
      samePath,
      findWorkspaceByPath,
      worktreeMenuState,
      currentSessionIdOf,
      panelShortcutAction,
      decorateWorkspaceSnapshot,
      worktreeKeyOf,
      scopeSessionIds,
      scopeWatchSessionIds,
      workingDirectoryOf,
      rosterEntries,
      terminalTitleOf,
      sessionTitleOf,
      createSnapshotStore,
      createTerminalPanelController,
      WorktreeTerminalPanel,
      WorktreeTerminalsToggle,
      WorkspacePicker
    };

    return module.exports;
  }
});
