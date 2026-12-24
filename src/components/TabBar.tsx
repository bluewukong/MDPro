import { useCallback, useRef } from "react";
import { useDocumentStore, type Tab } from "../stores/document";

/** 仍在解析或有未刷新外部变更的标签，展示一个小圆点提示状态。 */
function isBusy(tab: Tab): boolean {
  return tab.parsing || tab.pendingReload;
}

/** 内嵌在工具栏中的多文档标签列表：横向滚动、点击切换、点击 × 关闭。 */
export function TabBar() {
  const tabs = useDocumentStore((state) => state.tabs);
  const activeTabId = useDocumentStore((state) => state.activeTabId);
  const activateTab = useDocumentStore((state) => state.activateTab);
  const closeTab = useDocumentStore((state) => state.closeTab);
  const itemRefs = useRef(new Map<string, HTMLDivElement>());

  const focusAndActivate = useCallback(
    (id: string) => {
      activateTab(id);
      itemRefs.current.get(id)?.focus();
    },
    [activateTab],
  );

  // WAI-ARIA Tabs 键盘导航：←/→ 循环切换，Home/End 跳首尾（自动激活当前焦点标签）。
  const onTabKeyDown = (
    id: string,
    event: React.KeyboardEvent<HTMLDivElement>,
  ) => {
    const index = tabs.findIndex((tab) => tab.id === id);
    if (index === -1) return;
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft")
      nextIndex = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = tabs.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    focusAndActivate(tabs[nextIndex].id);
  };

  if (tabs.length === 0) return null;

  return (
    <div
      className="toolbar-tabs"
      role="tablist"
      aria-label="已打开的文档"
      aria-orientation="horizontal"
    >
      {tabs.map((tab) => {
        const active = tab.id === activeTabId;
        return (
          <div
            key={tab.id}
            ref={(element) => {
              if (element) itemRefs.current.set(tab.id, element);
              else itemRefs.current.delete(tab.id);
            }}
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            className={`toolbar-tabs__item${active ? " is-active" : ""}`}
            onClick={() => activateTab(tab.id)}
            onKeyDown={(event) => onTabKeyDown(tab.id, event)}
            title={tab.doc.path}
          >
            {isBusy(tab) && <span className="toolbar-tabs__dot" aria-hidden />}
            <span className="toolbar-tabs__name">{tab.doc.name}</span>
            <button
              type="button"
              className="toolbar-tabs__close"
              aria-label={`关闭 ${tab.doc.name}`}
              onClick={(event) => {
                event.stopPropagation();
                closeTab(tab.id);
              }}
            >
              ×
            </button>
          </div>
        );
      })}
    </div>
  );
}
