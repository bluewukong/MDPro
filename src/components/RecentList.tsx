import { X } from "lucide-react";
import { useDocumentStore } from "../stores/document";

interface RecentListProps {
  /** page 用于起始页，sidebar 用于侧栏标签页。 */
  variant?: "page" | "sidebar";
}

export function RecentList({ variant = "page" }: RecentListProps) {
  const recent = useDocumentStore((state) => state.recent);
  const openFile = useDocumentStore((state) => state.openFile);
  const removeRecentItem = useDocumentStore((state) => state.removeRecentItem);

  if (recent.length === 0) {
    return (
      <p className="sidebar__empty">
        {variant === "sidebar" ? "暂无浏览记录" : "还没有打开过文档"}
      </p>
    );
  }

  return (
    <section
      className={`recent${variant === "sidebar" ? " recent--sidebar" : ""}`}
    >
      {variant === "page" && <h2 className="recent__head">最近打开</h2>}
      <ul className="recent__list">
        {recent.map((item) => (
          <li key={item.path} className="recent__row">
            <button
              type="button"
              className={`recent__item${item.missing ? " is-missing" : ""}`}
              onClick={() => void openFile(item.path)}
              disabled={item.missing}
              title={item.path}
            >
              <span className="recent__name">{item.name}</span>
              <span className="recent__dir">
                {item.missing ? "文件已移动或删除" : item.dir}
              </span>
            </button>
            <button
              type="button"
              className="recent__remove"
              aria-label="从最近记录中移除"
              onClick={() => void removeRecentItem(item.path)}
            >
              <X size={13} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
