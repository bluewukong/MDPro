//! 打印 / 导出 PDF（PRD FR-08 / TECH_DESIGN 7.4）。
//!
//! 打印期间暂停文件监视触发的重渲染：先 stop_watch，唤起系统打印对话框，
//! 收到 afterprint 后再恢复监视。isPrinting 供事件回调额外兜底。

import { startWatch, stopWatch } from "../lib/bridge";
import { useDocumentStore } from "../stores/document";

let printing = false;

export function isPrinting(): boolean {
  return printing;
}

export function printDocument(): void {
  const doc = useDocumentStore.getState().doc;
  printing = true;

  const resume = () => {
    printing = false;
    window.removeEventListener("afterprint", resume);
    const current = useDocumentStore.getState().doc;
    if (current) {
      void startWatch(current.id, current.path).catch(() => undefined);
    }
  };
  window.addEventListener("afterprint", resume);

  void (doc ? stopWatch() : Promise.resolve()).finally(() => {
    window.print();
  });
}
