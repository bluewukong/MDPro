import { CircleAlert } from "lucide-react";
import { useDocumentStore } from "../stores/document";

export function ErrorPage() {
  const error = useDocumentStore((state) => state.error);
  const failedPath = useDocumentStore((state) => state.failedPath);
  const openViaDialog = useDocumentStore((state) => state.openViaDialog);
  const retryAsUtf8 = useDocumentStore((state) => state.retryAsUtf8);
  const closeDocument = useDocumentStore((state) => state.closeDocument);

  const canForceUtf8 = error?.code === "encoding_unknown";

  return (
    <div className="state-page">
      <CircleAlert size={28} className="state-page__icon" aria-hidden />
      <h1 className="state-page__title">无法打开文档</h1>
      <p className="state-page__subtitle">{error?.message ?? "未知错误"}</p>
      {failedPath && (
        <p className="state-page__path" title={failedPath}>
          {failedPath}
        </p>
      )}

      <div className="state-page__actions">
        <button
          type="button"
          className="btn btn--primary"
          onClick={() => void openViaDialog()}
        >
          重新选择文件
        </button>
        {canForceUtf8 && (
          <button type="button" className="btn" onClick={() => void retryAsUtf8()}>
            强制按 UTF-8 显示
          </button>
        )}
        <button type="button" className="btn btn--ghost" onClick={closeDocument}>
          返回
        </button>
      </div>
    </div>
  );
}
