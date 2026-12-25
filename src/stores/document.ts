import { create } from "zustand";
import {
  openDocument,
  pickMarkdownFile,
  reloadDocument,
  releaseDocumentDir,
  removeRecent,
} from "../lib/bridge";
import { flushPosition, resetTracking } from "../reader/position";
import { buildSampleDocument } from "../reader/sample-document";
import type { AppError, DocumentPayload, RecentItem } from "../shared/ipc";
import { toAppError } from "../shared/ipc";
import type { Heading, WorkerMessage } from "../shared/worker-protocol";
import { useSettingsStore } from "./settings";
import { useUiStore } from "./ui";

type Status = "idle" | "loading" | "ready" | "error";

/** 一个已打开文档的运行时视图；多标签并存、互不干扰。 */
export interface Tab {
  id: string;
  doc: DocumentPayload;
  chunks: string[];
  headings: Heading[];
  frontMatter: Record<string, unknown> | null;
  parsing: boolean;
  sourceFallback: boolean;
  pendingReload: boolean;
  invalid: boolean;
}

interface OpenOptions {
  forceEncoding?: string;
  /** 后台打开：创建标签但不激活（如批量拖拽时的其余文件）。 */
  background?: boolean;
}

interface DocumentState {
  status: Status;
  tabs: Tab[];
  activeTabId: string | null;
  // —— 活动投影：恒等于活动标签的对应字段，供现有消费者零改动读取 ——
  doc: DocumentPayload | null;
  chunks: string[];
  headings: Heading[];
  frontMatter: Record<string, unknown> | null;
  parsing: boolean;
  sourceFallback: boolean;
  pendingReload: boolean;
  invalid: boolean;
  error: AppError | null;
  failedPath: string | null;
  notice: string | null;
  recent: RecentItem[];
  openFile: (path: string, options?: OpenOptions) => Promise<void>;
  openViaDialog: () => Promise<void>;
  /** 打开内置示例文档（虚拟内容，不读磁盘、不监视、不进最近记录）。 */
  openSample: () => void;
  retryAsUtf8: () => Promise<void>;
  navigateInCurrentTab: (path: string, options?: OpenOptions) => Promise<void>;
  activateTab: (id: string) => void;
  closeTab: (id: string) => void;
  closeDocument: () => void;
  dismissNotice: () => void;
  setNotice: (message: string | null) => void;
  setRecent: (recent: RecentItem[]) => void;
  removeRecentItem: (path: string) => Promise<void>;
  handleExternalChange: () => Promise<void>;
  applyReload: (reason: string) => Promise<void>;
  markInvalid: () => void;
  reopenDocument: () => Promise<void>;
  dismissPendingReload: () => void;
  /** 影响解析结果的设置变更后，重新解析所有已打开标签。 */
  reparseTabs: () => void;
}

/** 活动投影字段集合。 */
type Projection = Pick<
  DocumentState,
  | "doc"
  | "chunks"
  | "headings"
  | "frontMatter"
  | "parsing"
  | "sourceFallback"
  | "pendingReload"
  | "invalid"
>;

let worker: Worker | null = null;
/** 单调递增：仅前台打开自增，用于保证「最后打开的标签获得激活」，
 *  避免慢请求的结果抢先激活覆盖用户最新意图。后台打开不参与竞争。 */
let openSeq = 0;

function stopWorker() {
  worker?.terminate();
  worker = null;
}

/** 取活动标签的字段快照，用于刷新顶层投影。 */
function projectionFor(
  tabs: Tab[],
  activeTabId: string | null,
): Projection {
  const active = tabs.find((t) => t.id === activeTabId) ?? null;
  if (!active) {
    return {
      doc: null,
      chunks: [],
      headings: [],
      frontMatter: null,
      parsing: false,
      sourceFallback: false,
      pendingReload: false,
      invalid: false,
    };
  }
  return {
    doc: active.doc,
    chunks: active.chunks,
    headings: active.headings,
    frontMatter: active.frontMatter,
    parsing: active.parsing,
    sourceFallback: active.sourceFallback,
    pendingReload: active.pendingReload,
    invalid: active.invalid,
  };
}

export const useDocumentStore = create<DocumentState>((set, get) => {
  /** 更新活动标签并同步刷新投影（保证切走再切回后状态不丢）。 */
  function updateActiveTab(updater: (tab: Tab) => Tab) {
    set((state) => {
      if (!state.activeTabId) return {};
      const tabs = state.tabs.map((t) =>
        t.id === state.activeTabId ? updater(t) : t,
      );
      return { tabs, ...projectionFor(tabs, state.activeTabId) };
    });
  }

  /** 关闭当前活动标签并激活另一个已打开的标签，避免同一文档出现重复标签 id。 */
  function reuseExistingTab(activeId: string, target: Tab) {
    const state = get();
    const leaving = state.tabs.find((t) => t.id === activeId);
    const tabs = state.tabs.filter((t) => t.id !== activeId);
    releaseDir(leaving?.doc.dir ?? "");
    set({
      tabs,
      activeTabId: target.id,
      status: "ready",
      error: null,
      failedPath: null,
      recent: mergeRecent(state.recent, target.doc),
      ...projectionFor(tabs, target.id),
    });
  }

  /** 单 worker 按 docId + version 路由消息到对应标签；
   *  仅当该标签是活动标签时刷新顶层投影（SC-001：切回瞬时呈现）。 */
  function ensureWorker() {
    if (worker) return;
    const current = new Worker(
      new URL("../renderer/markdown.worker.ts", import.meta.url),
      { type: "module" },
    );
    worker = current;

    current.onmessage = (event: MessageEvent<WorkerMessage>) => {
      const message = event.data;
      const state = get();
      const tab = state.tabs.find(
        (t) => t.doc.id === message.docId && t.doc.version === message.version,
      );
      if (!tab) return;
      const isActive = state.activeTabId === tab.id;

      switch (message.type) {
        case "chunk": {
          const tabs = state.tabs.map((t) =>
            t.id === tab.id ? { ...t, chunks: [...t.chunks, message.html] } : t,
          );
          set({ tabs, ...(isActive ? projectionFor(tabs, tab.id) : {}) });
          break;
        }
        case "done": {
          const tabs = state.tabs.map((t) =>
            t.id === tab.id
              ? {
                  ...t,
                  headings: message.headings,
                  frontMatter: message.frontMatter,
                  parsing: false,
                }
              : t,
          );
          set({
            tabs,
            ...(isActive ? projectionFor(tabs, tab.id) : {}),
            ...(isActive && message.notice ? { notice: message.notice } : {}),
          });
          break;
        }
        case "error": {
          const tabs = state.tabs.map((t) =>
            t.id === tab.id
              ? { ...t, parsing: false, sourceFallback: true }
              : t,
          );
          set({
            tabs,
            ...(isActive ? projectionFor(tabs, tab.id) : {}),
            notice: isActive
              ? "部分内容无法渲染，已切换为源码视图"
              : state.notice,
          });
          break;
        }
      }
    };

    current.onerror = () => {
      const state = get();
      const tabs = state.tabs.map((t) =>
        t.parsing ? { ...t, parsing: false, sourceFallback: true } : t,
      );
      set({
        tabs,
        ...(state.activeTabId ? projectionFor(tabs, state.activeTabId) : {}),
        notice: "渲染进程异常，已切换为源码视图",
      });
    };
  }

  function startParse(doc: DocumentPayload) {
    ensureWorker();
    worker?.postMessage({
      type: "parse",
      docId: doc.id,
      version: doc.version,
      markdown: doc.content,
      fileName: doc.name,
      renderHtml: useSettingsStore.getState().settings.renderHtml,
    });
  }

  /** 新建一个标签并按需激活，然后启动解析。 */
  function createTab(doc: DocumentPayload, activate: boolean) {
    const tab: Tab = {
      id: doc.id,
      doc,
      chunks: [],
      headings: [],
      frontMatter: null,
      parsing: true,
      sourceFallback: false,
      pendingReload: false,
      invalid: false,
    };
    set((state) => {
      const tabs = [...state.tabs, tab];
      const activeTabId = activate ? tab.id : state.activeTabId;
      return {
        tabs,
        activeTabId,
        status: "ready",
        error: null,
        failedPath: null,
        recent: mergeRecent(state.recent, doc),
        ...projectionFor(tabs, activeTabId),
      };
    });
    startParse(doc);
  }

  return {
    status: "idle",
    tabs: [],
    activeTabId: null,
    doc: null,
    chunks: [],
    headings: [],
    frontMatter: null,
    parsing: false,
    sourceFallback: false,
    error: null,
    failedPath: null,
    notice: null,
    recent: [],
    pendingReload: false,
    invalid: false,

    async openFile(path, options) {
      const background = options?.background === true;

      // 复用：同路径已打开则直接切过去（FR-005），不产生重复标签。
      const existing = get().tabs.find(
        (t) => t.doc.path.toLowerCase() === path.toLowerCase(),
      );
      if (existing) {
        if (!background) get().activateTab(existing.id);
        return;
      }

      const previous = get().doc;
      // 切换前先落盘当前活动标签的阅读位置；后台打开不打扰当前视图。
      if (previous && !background) await flushPosition();
      if (!background) {
        set({
          status: previous ? "ready" : "loading",
          error: null,
          failedPath: null,
        });
      }

      const seq = background ? 0 : ++openSeq;

      let doc: DocumentPayload;
      try {
        doc = await openDocument(path, options?.forceEncoding);
      } catch (error) {
        const appError = toAppError(error);
        // 丢弃链接跳转携带的锚点，避免影响下次打开的位置逻辑。
        useUiStore.getState().setPendingAnchor(null);
        const state = get();
        if (state.tabs.length > 0) {
          // 已有标签可读：仅提示，保留当前视图（FR-001）。
          set({ notice: appError.message });
        } else if (seq === openSeq) {
          // 没有任何标签时，以最新一次打开的失败为准展示错误页。
          set({ status: "error", error: appError, failedPath: path });
        }
        return;
      }

      // 慢请求结果到达时若已有更新的前台打开发生，则作为后台标签加入，
      // 不抢激活权，保证「最后打开的标签在前」。
      const activate = !background && seq === openSeq;
      if (activate) resetTracking();
      createTab(doc, activate);
    },

    async openViaDialog() {
      try {
        const path = await pickMarkdownFile();
        if (path) await get().openFile(path);
      } catch (error) {
        set({ notice: toAppError(error).message });
      }
    },

    openSample() {
      // 已打开则直接切回，避免重复创建标签。
      const existing = get().tabs.find((tab) => tab.doc.sample);
      if (existing) {
        get().activateTab(existing.id);
        return;
      }
      const previous = get().doc;
      // flushPosition 同步快照 current，随后 resetTracking 清槽，互不影响。
      if (previous) void flushPosition();
      resetTracking();
      createTab(buildSampleDocument(), true);
    },

    async retryAsUtf8() {
      const path = get().failedPath ?? get().doc?.path;
      if (!path) return;
      await get().navigateInCurrentTab(path, { forceEncoding: "utf-8" });
    },

    /** 在当前活动标签内打开另一份文档（文档内本地链接 / 重新打开 / 重试编码）。 */
    async navigateInCurrentTab(path, options) {
      const state = get();
      const activeId = state.activeTabId;
      // 没有活动标签时退化为新开标签。
      if (!activeId) return get().openFile(path, options);

      // 目标文档已在其他标签打开：直接复用它并关闭当前标签，避免出现重复 id
      // 的标签（锚点由 Reader 在 doc 切换后消费 pendingAnchor 生效）。
      const existing = state.tabs.find(
        (t) =>
          t.id !== activeId &&
          t.doc.path.toLowerCase() === path.toLowerCase(),
      );
      if (existing) {
        void flushPosition();
        resetTracking();
        reuseExistingTab(activeId, existing);
        return;
      }

      const seq = ++openSeq;
      await flushPosition();
      set({ status: "ready", error: null, failedPath: null });

      let doc: DocumentPayload;
      try {
        doc = await openDocument(path, options?.forceEncoding);
      } catch (error) {
        const appError = toAppError(error);
        useUiStore.getState().setPendingAnchor(null);
        // 导航失败：留在当前标签，仅提示。
        set({ notice: appError.message });
        return;
      }

      if (seq !== openSeq) {
        releaseDir(doc.dir); // 丢弃刚获取的目录许可，避免白名单引用泄漏
        return; // 被更新的打开覆盖，丢弃本次结果
      }
      // 加载期间该文档可能已在其他标签打开：同样复用，不再替换当前标签 id。
      const duplicate = get().tabs.find(
        (t) => t.id !== activeId && t.id === doc.id,
      );
      if (duplicate) {
        releaseDir(doc.dir);
        resetTracking();
        reuseExistingTab(activeId, duplicate);
        return;
      }
      const previousDir =
        state.tabs.find((t) => t.id === activeId)?.doc.dir ?? "";
      resetTracking();
      set((state) => {
        const tabs = state.tabs.map((t) =>
          t.id === activeId
            ? {
                ...t,
                id: doc.id,
                doc,
                chunks: [],
                headings: [],
                frontMatter: null,
                parsing: true,
                sourceFallback: false,
                pendingReload: false,
                invalid: false,
              }
            : t,
        );
        return {
          tabs,
          activeTabId: doc.id,
          status: "ready",
          error: null,
          failedPath: null,
          recent: mergeRecent(state.recent, doc),
          ...projectionFor(tabs, doc.id),
        };
      });
      releaseDir(previousDir);
      startParse(doc);
    },

    activateTab(id) {
      const state = get();
      if (state.activeTabId === id) return;
      const tab = state.tabs.find((t) => t.id === id);
      if (!tab) return;
      // flushPosition 同步快照 current，随后 resetTracking 清槽，互不影响。
      void flushPosition();
      resetTracking();
      set((state) => ({
        activeTabId: id,
        ...projectionFor(state.tabs, id),
      }));
    },

    closeTab(id) {
      const state = get();
      const idx = state.tabs.findIndex((t) => t.id === id);
      if (idx === -1) return;
      const closing = state.tabs[idx];
      const closingActive = state.activeTabId === id;
      // 只有关闭活动标签才需要落盘并重置位置跟踪；后台标签不影响当前阅读。
      if (closingActive) {
        void flushPosition();
        resetTracking();
      }
      releaseDir(closing.doc.dir);

      const tabs = state.tabs.filter((t) => t.id !== id);
      let activeTabId = state.activeTabId;
      if (closingActive) {
        // 优先激活右侧相邻，其次左侧；无剩余则回到起始页。
        const neighbor = tabs[idx] ?? tabs[idx - 1] ?? null;
        activeTabId = neighbor?.id ?? null;
      }

      if (tabs.length === 0) {
        stopWorker();
        set({
          status: "idle",
          tabs: [],
          activeTabId: null,
          ...projectionFor([], null),
          error: null,
          failedPath: null,
        });
        return;
      }
      set({ tabs, activeTabId, ...projectionFor(tabs, activeTabId) });
    },

    closeDocument() {
      const id = get().activeTabId;
      if (id) get().closeTab(id);
    },

    dismissNotice() {
      set({ notice: null });
    },

    setNotice(message) {
      set({ notice: message });
    },

    setRecent(recent) {
      set({ recent });
    },

    async removeRecentItem(path) {
      try {
        const recent = await removeRecent(path);
        set({ recent });
      } catch (error) {
        set({ notice: toAppError(error).message });
      }
    },

    async handleExternalChange() {
      const autoReload = useSettingsStore.getState().settings.autoReload;
      if (autoReload) {
        await get().applyReload("external");
      } else {
        updateActiveTab((t) => ({ ...t, pendingReload: true }));
      }
    },

    /** 重读当前活动标签文档并重新解析；保留最近记录与阅读位置（PRD FR-07）。 */
    async applyReload(reason) {
      const activeId = get().activeTabId;
      const current = get().doc;
      if (!current || !activeId) return;
      // 示例文档无磁盘来源，刷新无意义，直接忽略。
      if (current.sample) return;
      // 刷新前落盘当前位置；Reader 的恢复 effect 会从 positions 读取最新值。
      await flushPosition();

      let payload: DocumentPayload;
      try {
        payload = await reloadDocument(current.id, reason);
      } catch (error) {
        updateActiveTab((t) => ({ ...t, pendingReload: false }));
        set({ notice: toAppError(error).message });
        return;
      }

      resetTracking();
      set((state) => {
        const tabs = state.tabs.map((t) =>
          t.id === activeId
            ? {
                ...t,
                id: payload.id,
                doc: payload,
                chunks: [],
                headings: [],
                frontMatter: null,
                parsing: true,
                sourceFallback: false,
                pendingReload: false,
                invalid: false,
              }
            : t,
        );
        return {
          tabs,
          activeTabId: payload.id,
          status: "ready",
          error: null,
          failedPath: null,
          ...projectionFor(tabs, payload.id),
          notice: reason === "manual" ? "文档已刷新" : "文档已更新",
        };
      });
      startParse(payload);
    },

    markInvalid() {
      updateActiveTab((t) => ({ ...t, invalid: true, pendingReload: false }));
    },

    async reopenDocument() {
      const current = get().doc;
      if (!current) return;
      // 示例文档无磁盘来源，重新打开无意义。
      if (current.sample) return;
      await get().navigateInCurrentTab(current.path);
    },

    dismissPendingReload() {
      updateActiveTab((t) => ({ ...t, pendingReload: false }));
    },

    reparseTabs() {
      const state = get();
      if (state.tabs.length === 0) return;
      // 终止旧 Worker：同一 docId/version 下旧渲染结果不能回流混入新结果。
      stopWorker();
      const tabs = state.tabs.map((t) => ({
        ...t,
        chunks: [],
        headings: [],
        frontMatter: null,
        parsing: true,
        sourceFallback: false,
      }));
      set({ tabs, ...projectionFor(tabs, state.activeTabId) });
      for (const tab of tabs) startParse(tab.doc);
    },
  };
});

/** 释放标签所在目录的 asset 访问许可（后端按目录引用计数回收，失败不影响阅读）。 */
function releaseDir(dir: string) {
  if (dir) void releaseDocumentDir(dir).catch(() => undefined);
}

/** 本地即时更新最近记录，与 Rust 侧去重规则保持一致。 */
function mergeRecent(recent: RecentItem[], doc: DocumentPayload): RecentItem[] {
  // 内置示例文档不进入最近记录，避免污染用户的真实历史。
  if (doc.sample) return recent;
  const rest = recent.filter(
    (item) => item.path.toLowerCase() !== doc.path.toLowerCase(),
  );
  return [
    {
      path: doc.path,
      name: doc.name,
      dir: doc.dir,
      openedAt: Date.now(),
      missing: false,
    },
    ...rest,
  ].slice(0, 20);
}
