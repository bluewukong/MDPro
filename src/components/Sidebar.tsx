import { FolderTree, History, ListTree } from "lucide-react";
import { useState } from "react";
import { useDocumentStore } from "../stores/document";
import { Explorer } from "./Explorer";
import { RecentList } from "./RecentList";
import { TocContent } from "./Toc";

type SidebarTab = "toc" | "recent" | "files";

const TABS: { id: SidebarTab; label: string; icon: typeof ListTree }[] = [
  { id: "toc", label: "目录", icon: ListTree },
  { id: "recent", label: "最近", icon: History },
  { id: "files", label: "文件", icon: FolderTree },
];

export function Sidebar() {
  const doc = useDocumentStore((state) => state.doc);
  const [tab, setTab] = useState<SidebarTab>("toc");

  const activeTab: SidebarTab = doc ? tab : tab === "toc" ? "recent" : tab;

  return (
    <aside className="sidebar">
      <div className="sidebar__tabs" role="tablist" aria-label="侧栏视图">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            className={`sidebar__tab${activeTab === id ? " is-active" : ""}`}
            onClick={() => setTab(id)}
            disabled={id === "toc" && !doc}
            title={label}
          >
            <Icon size={14} aria-hidden />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {activeTab === "toc" && doc && <TocContent />}

      {activeTab === "recent" && <RecentList variant="sidebar" />}

      {activeTab === "files" &&
        (doc ? (
          <Explorer dir={doc.dir} currentPath={doc.path} />
        ) : (
          <p className="sidebar__empty">打开文档后可浏览所在文件夹</p>
        ))}
    </aside>
  );
}
