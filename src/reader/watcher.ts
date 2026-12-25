//! 前端文件监视接线（TECH_DESIGN 7.3 / PRD FR-07）。
//!
//! - 文档打开成功后 start_watch，切换/关闭时 stop_watch。
//! - 监听 document:changed / document:invalid / watch:error 三个事件。

import { useEffect } from "react";
import { listen } from "@tauri-apps/api/event";
import { startWatch, stopWatch } from "../lib/bridge";
import { useDocumentStore } from "../stores/document";
import { isPrinting } from "./print";

interface ChangedPayload {
  docId: string;
  modifiedAt: number;
}
interface InvalidPayload {
  docId: string;
  reason: string;
}
interface WatchErrorPayload {
  docId: string;
  message: string;
}

export function useDocumentWatcher() {
  const docId = useDocumentStore((state) => state.doc?.id);
  const docPath = useDocumentStore((state) => state.doc?.path);
  const docSample = useDocumentStore((state) => state.doc?.sample);

  // 随文档切换启停监视器；单文档阅读器同一时刻只监视一个文件。
  useEffect(() => {
    // 示例文档无真实路径，不启动监视（否则会触发 watch:error 提示）。
    if (!docId || !docPath || docSample) {
      void stopWatch();
      return;
    }
    // 以该标签上次读取时的 mtime/size 作为基线，切回后台标签时后端可比对出
    // 离开期间的外部修改。不放进依赖，避免同文档 reload 后重复重启监视器。
    const current = useDocumentStore.getState().doc;
    const expected =
      current && current.id === docId
        ? { mtime: current.modifiedAt, size: current.size }
        : undefined;
    void startWatch(docId, docPath, expected).catch(() => undefined);
    return () => {
      void stopWatch();
    };
  }, [docId, docPath, docSample]);

  // 事件监听只注册一次；回调通过 getState 读取最新文档。
  useEffect(() => {
    const unlisteners: Array<() => void> = [];

    const setup = async () => {
      const u1 = await listen<ChangedPayload>("document:changed", (event) => {
        const store = useDocumentStore.getState();
        if (!store.doc || store.doc.id !== event.payload.docId) return;
        if (isPrinting()) return; // 打印期间跳过自动刷新（TECH_DESIGN 7.4）
        void store.handleExternalChange();
      });

      const u2 = await listen<InvalidPayload>("document:invalid", (event) => {
        const store = useDocumentStore.getState();
        if (!store.doc || store.doc.id !== event.payload.docId) return;
        store.markInvalid();
      });

      const u3 = await listen<WatchErrorPayload>("watch:error", (event) => {
        useDocumentStore.setState({
          notice: event.payload.message || "文件监视出错，自动刷新已停止",
        });
      });

      unlisteners.push(u1, u2, u3);
    };

    void setup();
    return () => {
      for (const unlisten of unlisteners) unlisten();
    };
  }, []);
}
