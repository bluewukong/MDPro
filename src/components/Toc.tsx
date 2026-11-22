import { ChevronDown, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Heading } from "../shared/worker-protocol";
import { useDocumentStore } from "../stores/document";

interface TocNode extends Heading {
  children: TocNode[];
}

let lockUntil = 0;

function buildTree(headings: Heading[]): TocNode[] {
  const roots: TocNode[] = [];
  const stack: TocNode[] = [];

  for (const heading of headings) {
    const node: TocNode = { ...heading, children: [] };
    while (stack.length > 0 && stack[stack.length - 1].level >= heading.level) {
      stack.pop();
    }
    if (stack.length > 0) stack[stack.length - 1].children.push(node);
    else roots.push(node);
    stack.push(node);
  }

  return roots;
}

function jumpTo(id: string) {
  const scroller = document.getElementById("reader");
  const target = document.getElementById(id);
  if (!scroller || !target) return;

  lockUntil = performance.now() + 400;
  const delta =
    target.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  scroller.scrollTo({ top: scroller.scrollTop + delta - 20, behavior: "smooth" });
}

interface ItemsProps {
  nodes: TocNode[];
  depth: number;
  activeId: string | null;
  collapsed: Set<string>;
  onToggle: (id: string) => void;
  onJump: (id: string) => void;
}

function TocItems({ nodes, depth, activeId, collapsed, onToggle, onJump }: ItemsProps) {
  return (
    <ul className={`toc__list toc__list--depth-${Math.min(depth, 3)}`}>
      {nodes.map((node) => {
        const hasChildren = node.children.length > 0;
        const isCollapsed = collapsed.has(node.id);

        return (
          <li key={node.id} className="toc__item">
            <div
              className={`toc__row${node.id === activeId ? " is-active" : ""}`}
              data-id={node.id}
            >
              {hasChildren ? (
                <button
                  type="button"
                  className="toc__chevron"
                  aria-label={isCollapsed ? "展开" : "折叠"}
                  onClick={() => onToggle(node.id)}
                >
                  {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                </button>
              ) : (
                <span className="toc__chevron toc__chevron--empty" />
              )}
              <button
                type="button"
                className="toc__label"
                title={node.text}
                onClick={() => onJump(node.id)}
              >
                {node.text || "（无标题）"}
              </button>
            </div>

            {hasChildren && !isCollapsed && (
              <TocItems
                nodes={node.children}
                depth={depth + 1}
                activeId={activeId}
                collapsed={collapsed}
                onToggle={onToggle}
                onJump={onJump}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function TocContent() {
  const headings = useDocumentStore((state) => state.headings);
  const doc = useDocumentStore((state) => state.doc);
  const tree = useMemo(() => buildTree(headings), [headings]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const listRef = useRef<HTMLElement>(null);

  // 滚动联动：只在章节切换时更新高亮，目录跳转后短暂锁定（PRD FR-04）。
  useEffect(() => {
    const scroller = document.getElementById("reader");
    if (!scroller || headings.length === 0) return;

    let raf = 0;
    const update = () => {
      raf = 0;
      if (performance.now() < lockUntil) return;

      const viewportTop = scroller.getBoundingClientRect().top;
      let current: string | null = null;
      for (const heading of headings) {
        const element = document.getElementById(heading.id);
        if (!element) continue;
        if (element.getBoundingClientRect().top - viewportTop <= 28) {
          current = heading.id;
        } else {
          break;
        }
      }
      setActiveId(current ?? headings[0]?.id ?? null);
    };

    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };

    update();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      scroller.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [headings, doc?.id, doc?.version]);

  // 当前项自动进入可见区域。
  useEffect(() => {
    if (!activeId) return;
    const item = listRef.current?.querySelector<HTMLElement>(
      `[data-id="${CSS.escape(activeId)}"]`,
    );
    item?.scrollIntoView({ block: "nearest" });
  }, [activeId]);

  const toggle = (id: string) => {
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const onJump = (id: string) => {
    setActiveId(id);
    jumpTo(id);
  };

  if (headings.length === 0) {
    return <p className="sidebar__empty">本文档没有可识别的标题</p>;
  }

  return (
    <nav className="toc" aria-label="文档目录" ref={listRef}>
      <TocItems
        nodes={tree}
        depth={0}
        activeId={activeId}
        collapsed={collapsed}
        onToggle={toggle}
        onJump={onJump}
      />
    </nav>
  );
}
