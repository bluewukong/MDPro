import { useDocumentStore, type Tab } from "../stores/document";

/** 仍在解析或有未刷新外部变更的标签，展示一个小圆点提示状态。 */
function isBusy(tab: Tab): boolean {
  return tab.parsing || tab.pendingReload;
}

/** 多文档标签栏：列出所有已打开文档，点击切换，点击 × 关闭。 */
export function TabBar() {
  const tabs = useDocumentStore((state) => state.tabs);
  const activeTabId = useDocumentStore((state) => state.activeTabId);
  const activateTab = useDocumentStore((state) => state.activateTab);
  const closeTab = useDocumentStore((state) => state.closeTab);

  if (tabs.length === 0) return null;

  return (
    <div className="tab-bar" role="tablist" aria-label="已打开的文档">
      {tabs.map((tab) => {
        const active = tab.id === activeTabId;
        return (
          <div
            key={tab.id}
            role="tab"
            aria-selected={active}
            className={`tab-bar__item${active ? " is-active" : ""}`}
            onClick={() => activateTab(tab.id)}
            title={tab.doc.path}
          >
            {isBusy(tab) && <span className="tab-bar__dot" aria-hidden />}
            <span className="tab-bar__name">{tab.doc.name}</span>
            <button
              type="button"
              className="tab-bar__close"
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
