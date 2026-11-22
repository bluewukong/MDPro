import { ChevronDown, ChevronRight, FileText, Folder, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { listDirectory } from "../lib/bridge";
import type { DirEntryInfo } from "../shared/ipc";
import { toAppError } from "../shared/ipc";
import { useDocumentStore } from "../stores/document";

interface ExplorerProps {
  dir: string;
  currentPath: string;
}

/** 单个目录节点：首次展开时才请求子项，避免一次性遍历整棵树。 */
function DirNode({
  entry,
  depth,
  currentPath,
}: {
  entry: DirEntryInfo;
  depth: number;
  currentPath: string;
}) {
  const [open, setOpen] = useState(false);
  const [children, setChildren] = useState<DirEntryInfo[] | null>(null);
  const [loading, setLoading] = useState(false);
  const requested = useRef(false);
  const openFile = useDocumentStore((state) => state.openFile);

  // 只在首次展开时请求一次；用 ref 防止依赖变化导致请求被中断或重复发起。
  useEffect(() => {
    if (!open || requested.current) return;
    requested.current = true;
    setLoading(true);
    listDirectory(entry.path)
      .then((items) => setChildren(items))
      .catch(() => setChildren([]))
      .finally(() => setLoading(false));
  }, [open, entry.path]);

  const indent = 6 + depth * 12;

  return (
    <li>
      <button
        type="button"
        className="explorer__row"
        style={{ paddingLeft: indent }}
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        title={entry.path}
      >
        <span className="explorer__chevron" aria-hidden>
          {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        </span>
        <Folder size={14} aria-hidden className="explorer__icon" />
        <span className="explorer__label">{entry.name}</span>
      </button>

      {open && (
        <ul className="explorer__list">
          {loading && (
            <li className="explorer__hint" style={{ paddingLeft: indent + 20 }}>
              正在读取…
            </li>
          )}
          {children?.length === 0 && !loading && (
            <li className="explorer__hint" style={{ paddingLeft: indent + 20 }}>
              空文件夹
            </li>
          )}
          {children?.map((child) =>
            child.isDir ? (
              <DirNode
                key={child.path}
                entry={child}
                depth={depth + 1}
                currentPath={currentPath}
              />
            ) : (
              <li key={child.path}>
                <button
                  type="button"
                  className={`explorer__row${
                    child.path === currentPath ? " is-active" : ""
                  }`}
                  style={{ paddingLeft: indent + 20 }}
                  onClick={() => void openFile(child.path)}
                  title={child.path}
                >
                  <FileText size={14} aria-hidden className="explorer__icon" />
                  <span className="explorer__label">{child.name}</span>
                </button>
              </li>
            ),
          )}
        </ul>
      )}
    </li>
  );
}

export function Explorer({ dir, currentPath }: ExplorerProps) {
  const [entries, setEntries] = useState<DirEntryInfo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);
  const openFile = useDocumentStore((state) => state.openFile);

  const reload = useCallback(() => setNonce((value) => value + 1), []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    listDirectory(dir)
      .then((items) => {
        if (!alive) return;
        setEntries(items);
        setError(null);
      })
      .catch((err) => {
        if (alive) setError(toAppError(err).message);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [dir, nonce]);

  const folderName = dir.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || dir;

  return (
    <div className="explorer">
      <div className="explorer__head">
        <span className="explorer__root" title={dir}>
          {folderName}
        </span>
        <button
          type="button"
          className="icon-btn icon-btn--sm"
          onClick={reload}
          title="刷新"
          aria-label="刷新文件列表"
        >
          <RefreshCw size={13} aria-hidden />
        </button>
      </div>

      {error ? (
        <p className="sidebar__empty">{error}</p>
      ) : loading ? (
        <p className="sidebar__empty">正在读取文件夹…</p>
      ) : entries.length === 0 ? (
        <p className="sidebar__empty">此文件夹没有 Markdown 文件</p>
      ) : (
        <ul className="explorer__list">
          {entries.map((entry) =>
            entry.isDir ? (
              <DirNode
                key={entry.path}
                entry={entry}
                depth={0}
                currentPath={currentPath}
              />
            ) : (
              <li key={entry.path}>
                <button
                  type="button"
                  className={`explorer__row${
                    entry.path === currentPath ? " is-active" : ""
                  }`}
                  style={{ paddingLeft: 6 }}
                  onClick={() => void openFile(entry.path)}
                  title={entry.path}
                >
                  <FileText size={14} aria-hidden className="explorer__icon" />
                  <span className="explorer__label">{entry.name}</span>
                </button>
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}
