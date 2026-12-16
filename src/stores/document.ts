import { create } from "zustand";
import {
  openDocument,
  pickMarkdownFile,
  reloadDocument,
  removeRecent,
} from "../lib/bridge";
import { flushPosition, resetTracking } from "../reader/position";
import type { AppError, DocumentPayload, RecentItem } from "../shared/ipc";
import { toAppError } from "../shared/ipc";
import type { Heading, WorkerMessage } from "../shared/worker-protocol";
import { useSettingsStore } from "./settings";
import { useUiStore } from "./ui";

type Status = "idle" | "loading" | "ready" | "error";

interface DocumentState {
  status: Status;
  doc: DocumentPayload | null;
  chunks: string[];
  headings: Heading[];
  frontMatter: Record<string, unknown> | null;
  parsing: boolean;
  sourceFallback: boolean;
  error: AppError | null;
  failedPath: string | null;
  notice: string | null;
  recent: RecentItem[];
  /** autoReload 关闭时，外部变更后置为 true，展示“点击刷新”横幅。 */
  pendingReload: boolean;
  /** 文件被删除/移动后置为 true，保留只读快照。 */
  invalid: boolean;
  openFile: (path: string, options?: { forceEncoding?: string }) => Promise<void>;
  openViaDialog: () => Promise<void>;
  retryAsUtf8: () => Promise<void>;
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
}

let worker: Worker | null = null;
let jobToken = 0;

function stopWorker() {
  worker?.terminate();
  worker = null;
}

export const useDocumentStore = create<DocumentState>((set, get) => {
  /** 只接受当前文档当前版本的消息，丢弃过期结果（TECH_DESIGN 6.2）。 */
  function startParse(doc: DocumentPayload) {
    stopWorker();
    const current = new Worker(
      new URL("../renderer/markdown.worker.ts", import.meta.url),
      { type: "module" },
    );
    worker = current;

    current.onmessage = (event: MessageEvent<WorkerMessage>) => {
      const message = event.data;
      const state = get();
      if (
        !state.doc ||
        message.docId !== state.doc.id ||
        message.version !== state.doc.version
      ) {
        return;
      }

      switch (message.type) {
        case "chunk":
          set({ chunks: [...state.chunks, message.html] });
          break;
        case "done":
          set({
            headings: message.headings,
            frontMatter: message.frontMatter,
            parsing: false,
          });
          break;
        case "error":
          set({
            parsing: false,
            sourceFallback: true,
            notice: "部分内容无法渲染，已切换为源码视图",
          });
          break;
      }
    };

    current.onerror = () => {
      set({
        parsing: false,
        sourceFallback: true,
        notice: "渲染进程异常，已切换为源码视图",
      });
    };

    current.postMessage({
      type: "parse",
      docId: doc.id,
      version: doc.version,
      markdown: doc.content,
    });
  }

  return {
    status: "idle",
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
      const token = ++jobToken;
      const previous = get().doc;
      // 切换文档前先落盘当前阅读位置（PRD FR-06）。
      if (previous) await flushPosition();
      // 保留当前文档继续可读，只提示新文件加载失败（PRD FR-01）。
      set({ status: previous ? "ready" : "loading", error: null, failedPath: null });

      let doc: DocumentPayload;
      try {
        doc = await openDocument(path, options?.forceEncoding);
      } catch (error) {
        const appError = toAppError(error);
        if (token !== jobToken) return;
        // 打开失败时丢弃链接跳转携带的锚点，避免影响下次打开的位置逻辑。
        useUiStore.getState().setPendingAnchor(null);
        if (previous) {
          set({ status: "ready", notice: appError.message });
        } else {
          set({ status: "error", error: appError, failedPath: path });
        }
        return;
      }

      if (token !== jobToken) return;

      resetTracking();
      set({
        status: "ready",
        doc,
        chunks: [],
        headings: [],
        frontMatter: null,
        parsing: true,
        sourceFallback: false,
        error: null,
        failedPath: null,
        invalid: false,
        pendingReload: false,
        recent: mergeRecent(get().recent, doc),
      });
      startParse(doc);
    },

    async openViaDialog() {
      try {
        const path = await pickMarkdownFile();
        if (path) await get().openFile(path);
      } catch (error) {
        set({ notice: toAppError(error).message });
      }
    },

    async retryAsUtf8() {
      const path = get().failedPath ?? get().doc?.path;
      if (!path) return;
      await get().openFile(path, { forceEncoding: "utf-8" });
    },

    closeDocument() {
      jobToken += 1;
      void flushPosition();
      resetTracking();
      stopWorker();
      set({
        status: "idle",
        doc: null,
        chunks: [],
        headings: [],
        frontMatter: null,
        parsing: false,
        sourceFallback: false,
        error: null,
        failedPath: null,
        invalid: false,
        pendingReload: false,
      });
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
        set({ pendingReload: true });
      }
    },

    /** 重读当前文档并重新解析；不重置最近记录，保留阅读位置（PRD FR-07）。 */
    async applyReload(reason) {
      const current = get().doc;
      if (!current) return;
      // 刷新前落盘当前位置；Reader 的恢复 effect 会从 positions 读取最新值。
      await flushPosition();

      let payload: DocumentPayload;
      try {
        payload = await reloadDocument(current.id, reason);
      } catch (error) {
        set({ notice: toAppError(error).message, pendingReload: false });
        return;
      }

      set({
        doc: payload,
        chunks: [],
        headings: [],
        frontMatter: null,
        parsing: true,
        sourceFallback: false,
        error: null,
        failedPath: null,
        invalid: false,
        pendingReload: false,
        notice: reason === "manual" ? "文档已刷新" : "文档已更新",
      });
      startParse(payload);
    },

    markInvalid() {
      set({ invalid: true, pendingReload: false });
    },

    async reopenDocument() {
      const current = get().doc;
      if (current) await get().openFile(current.path);
    },

    dismissPendingReload() {
      set({ pendingReload: false });
    },
  };
});

/** 本地即时更新最近记录，与 Rust 侧去重规则保持一致。 */
function mergeRecent(recent: RecentItem[], doc: DocumentPayload): RecentItem[] {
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
