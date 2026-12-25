import { BookOpen, FolderOpen } from "lucide-react";
import { useDocumentStore } from "../stores/document";
import { RecentList } from "./RecentList";

export function StartPage() {
  const openViaDialog = useDocumentStore((state) => state.openViaDialog);
  const openSample = useDocumentStore((state) => state.openSample);

  return (
    <div className="state-page state-page--start">
      <div className="brand-mark" aria-hidden>
        M
      </div>
      <h1 className="state-page__title">MDPro</h1>
      <p className="state-page__subtitle">Markdown, Beautifully Read.</p>

      <button
        type="button"
        className="btn btn--primary btn--large"
        onClick={() => void openViaDialog()}
      >
        <FolderOpen size={18} aria-hidden />
        <span>打开文件</span>
      </button>

      <button
        type="button"
        className="btn btn--ghost"
        onClick={() => openSample()}
      >
        <BookOpen size={16} aria-hidden />
        <span>查看示例文档</span>
      </button>

      <p className="state-page__hint">或将文档拖入窗口</p>
      <p className="state-page__meta">
        支持 Markdown · JSON · YAML · XML · TOML · INI / conf
      </p>

      <RecentList />
    </div>
  );
}
