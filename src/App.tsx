import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ErrorPage } from "./components/ErrorPage";
import { Reader } from "./components/Reader";
import { SearchBar } from "./components/SearchBar";
import { Sidebar } from "./components/Sidebar";
import { StartPage } from "./components/StartPage";
import { TabBar } from "./components/TabBar";
import { Toolbar } from "./components/Toolbar";
import { getBootstrapState } from "./lib/bridge";
import { printDocument } from "./reader/print";
import { flushPosition, loadPositions } from "./reader/position";
import { useDocumentWatcher } from "./reader/watcher";
import { useDocumentStore } from "./stores/document";
import { useSearchStore } from "./stores/search";
import { useSettingsStore } from "./stores/settings";
import { useUiStore } from "./stores/ui";

let bootstrapped = false;

export default function App() {
  const status = useDocumentStore((state) => state.status);
  const doc = useDocumentStore((state) => state.doc);
  const notice = useDocumentStore((state) => state.notice);
  const dismissNotice = useDocumentStore((state) => state.dismissNotice);
  const openFile = useDocumentStore((state) => state.openFile);
  const pendingReload = useDocumentStore((state) => state.pendingReload);
  const invalid = useDocumentStore((state) => state.invalid);
  const applyReload = useDocumentStore((state) => state.applyReload);
  const dismissPendingReload = useDocumentStore(
    (state) => state.dismissPendingReload,
  );
  const reopenDocument = useDocumentStore((state) => state.reopenDocument);
  const closeDocument = useDocumentStore((state) => state.closeDocument);
  const tabs = useDocumentStore((state) => state.tabs);
  const activeTabId = useDocumentStore((state) => state.activeTabId);

  const sidebarOpen = useSettingsStore((state) => state.settings.sidebarOpen);
  const focusMode = useUiStore((state) => state.focusMode);
  const zoomSrc = useUiStore((state) => state.zoomSrc);
  const hoveredLink = useUiStore((state) => state.hoveredLink);
  const searchOpen = useSearchStore((state) => state.open);

  const [dragging, setDragging] = useState(false);

  // 挂载文件监视：文档打开后 start_watch，切换/关闭时 stop_watch，并监听变更事件。
  useDocumentWatcher();

  // 启动时加载设置、最近记录、阅读位置，再消费文件关联参数。
  useEffect(() => {
    if (bootstrapped) return;
    bootstrapped = true;

    void (async () => {
      try {
        const state = await getBootstrapState();
        useSettingsStore.getState().init(state.settings);
        useDocumentStore.getState().setRecent(state.recent);
        loadPositions(state.positions);
      } catch {
        // 状态文件损坏时按默认值继续
      }

      try {
        const path = await invoke<string | null>("get_startup_path");
        if (path) await useDocumentStore.getState().openFile(path);
      } catch {
        // 无启动参数
      }
    })();
  }, []);

  // 第二个实例通过文件关联/命令行打开文件时，由 Rust 单实例插件转发到本窗口。
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;

    listen<string>("open-file", (event) => {
      if (event.payload) void useDocumentStore.getState().openFile(event.payload);
    })
      .then((stop) => {
        if (disposed) stop();
        else unlisten = stop;
      })
      .catch(() => undefined);

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  // 拖拽入窗：交给 Tauri 的文件事件，才能拿到真实路径。
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;

    getCurrentWebview()
      .onDragDropEvent((event) => {
        const payload = event.payload;
        if (payload.type === "enter" || payload.type === "over") {
          setDragging(true);
        } else if (payload.type === "leave") {
          setDragging(false);
        } else if (payload.type === "drop") {
          setDragging(false);
          // 多文件拖拽：首个激活，其余作为后台标签打开（FR-001）。
          const mdPaths = payload.paths.filter((p) =>
            /\.(md|markdown|mdown|mkd|mkdn)$/i.test(p),
          );
          if (mdPaths.length === 0) return;
          const [first, ...rest] = mdPaths;
          void openFile(first);
          for (const path of rest) {
            void useDocumentStore.getState().openFile(path, {
              background: true,
            });
          }
        }
      })
      .then((stop) => {
        if (disposed) stop();
        else unlisten = stop;
      })
      .catch(() => undefined);

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [openFile]);

  // 全局快捷键（PRD 7.6）。
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const ui = useUiStore.getState();
      const search = useSearchStore.getState();
      const settingsState = useSettingsStore.getState();
      const ctrl = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable;

      // Esc 最高优先级：先关搜索条（即使焦点在输入框内，PRD 7.5）。
      if (event.key === "Escape" && search.open) {
        event.preventDefault();
        search.closeSearch();
        return;
      }
      // 输入框内只放行 Esc 与 Ctrl 组合键，其余交给输入框默认行为。
      if (typing && !ctrl && event.key !== "Escape") return;

      if (ctrl && key === "f") {
        event.preventDefault();
        search.openSearch();
        return;
      }
      if (ctrl && key === "p") {
        event.preventDefault();
        printDocument();
        return;
      }

      if (ctrl && key === "o") {
        event.preventDefault();
        void useDocumentStore.getState().openViaDialog();
        return;
      }
      if (ctrl && event.key === ",") {
        event.preventDefault();
        ui.setSettingsOpen(!ui.settingsOpen);
        return;
      }
      if (ctrl && event.shiftKey && key === "f") {
        event.preventDefault();
        ui.toggleFocus();
        return;
      }
      if (ctrl && event.key === "0") {
        event.preventDefault();
        settingsState.update({ fontSize: 16 });
        return;
      }

      const scroller = document.getElementById("reader");
      if (ctrl && event.key === "Home" && scroller) {
        event.preventDefault();
        scroller.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      if (ctrl && event.key === "End" && scroller) {
        event.preventDefault();
        scroller.scrollTo({ top: scroller.scrollHeight, behavior: "smooth" });
        return;
      }

      if (event.key === "Escape") {
        if (ui.zoomSrc) ui.setZoomSrc(null);
        else if (ui.settingsOpen) ui.setSettingsOpen(false);
        else if (ui.focusMode) ui.setFocusMode(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Ctrl + 滚轮只调整正文字号，不缩放页面（PRD FR-03）。
  useEffect(() => {
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      const current = useSettingsStore.getState().settings.fontSize;
      const next = Math.min(22, Math.max(14, current + (event.deltaY < 0 ? 1 : -1)));
      if (next !== current) useSettingsStore.getState().update({ fontSize: next });
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    return () => window.removeEventListener("wheel", onWheel);
  }, []);

  // 失焦与关闭窗口前落盘阅读位置。
  useEffect(() => {
    const onBlur = () => void flushPosition();
    window.addEventListener("blur", onBlur);
    return () => window.removeEventListener("blur", onBlur);
  }, []);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let closed = false;

    getCurrentWindow()
      .onCloseRequested((event) => {
        if (closed) return;
        closed = true;
        event.preventDefault();
        void Promise.race([
          flushPosition(),
          new Promise((resolve) => window.setTimeout(resolve, 300)),
        ]).finally(() => {
          void getCurrentWindow().destroy();
        });
      })
      .then((stop) => {
        unlisten = stop;
      })
      .catch(() => undefined);

    return () => unlisten?.();
  }, []);

  useEffect(() => {
    const title = doc ? `${doc.name} — MDPro` : "MDPro";
    void getCurrentWindow()
      .setTitle(title)
      .catch(() => undefined);
  }, [doc?.name]);

  // 切换标签时清空搜索，避免 A 的命中/高亮串到 B（FR-002 边界）。
  useEffect(() => {
    useSearchStore.getState().closeSearch();
  }, [activeTabId]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(dismissNotice, 3000);
    return () => window.clearTimeout(timer);
  }, [notice, dismissNotice]);

  return (
    <div className={`app${focusMode ? " app--focus" : ""}`}>
      {tabs.length > 0 && !focusMode && <TabBar />}
      {status !== "idle" && !focusMode && <Toolbar />}

      {searchOpen && doc && <SearchBar />}

      {invalid && doc && (
        <div className="banner banner--danger" role="alert">
          <span>文件已失效，当前内容为只读快照</span>
          <div className="banner__actions">
            <button
              type="button"
              className="btn btn--quiet"
              onClick={() => void reopenDocument()}
            >
              重新打开
            </button>
            <button
              type="button"
              className="btn btn--quiet"
              onClick={() => closeDocument()}
            >
              关闭文档
            </button>
          </div>
        </div>
      )}

      {pendingReload && doc && !invalid && (
        <div className="banner" role="status">
          <span>文档已更新</span>
          <div className="banner__actions">
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => void applyReload("manual")}
            >
              刷新
            </button>
            <button
              type="button"
              className="btn btn--quiet"
              onClick={dismissPendingReload}
            >
              忽略
            </button>
          </div>
        </div>
      )}

      <div className="app__body">
        {sidebarOpen && !focusMode && <Sidebar />}

        {doc ? (
          <Reader />
        ) : status === "error" ? (
          <ErrorPage />
        ) : status === "loading" ? (
          <div className="state-page">
            <p className="state-page__subtitle">正在打开文档…</p>
          </div>
        ) : (
          <StartPage />
        )}
      </div>

      {dragging && <div className="drop-overlay">松手打开文档</div>}

      {doc && hoveredLink && (
        <div className="link-status" role="status">
          {hoveredLink}
        </div>
      )}

      {notice && (
        <div className="notice" role="status">
          {notice}
        </div>
      )}

      {zoomSrc && (
        <div
          className="zoom-overlay"
          role="dialog"
          aria-label="图片预览"
          onClick={() => useUiStore.getState().setZoomSrc(null)}
        >
          <img src={zoomSrc} alt="" />
        </div>
      )}

      {focusMode && <div className="focus-hint">按 Esc 退出专注模式</div>}
    </div>
  );
}
