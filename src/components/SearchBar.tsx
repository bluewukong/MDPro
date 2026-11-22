import { ChevronDown, ChevronUp, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { useSearchStore } from "../stores/search";

export function SearchBar() {
  const query = useSearchStore((state) => state.query);
  const matches = useSearchStore((state) => state.matches);
  const currentIndex = useSearchStore((state) => state.currentIndex);
  const total = useSearchStore((state) => state.total);
  const truncated = useSearchStore((state) => state.truncated);
  const focusNonce = useSearchStore((state) => state.focusNonce);
  const setQuery = useSearchStore((state) => state.setQuery);
  const next = useSearchStore((state) => state.next);
  const prev = useSearchStore((state) => state.prev);
  const closeSearch = useSearchStore((state) => state.closeSearch);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    input.select();
  }, [focusNonce]);

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      if (event.shiftKey) prev();
      else next();
    } else if (event.key === "Escape") {
      event.preventDefault();
      closeSearch();
    }
  };

  const hasQuery = query.trim().length > 0;
  const count = hasQuery
    ? matches.length > 0
      ? `${currentIndex + 1} / ${total}${truncated ? "+" : ""}`
      : "未找到匹配内容"
    : "";

  return (
    <div className="search-bar" role="search">
      <div className="search-bar__field">
        <span className="search-bar__icon" aria-hidden>
          <SearchGlyph />
        </span>
        <input
          ref={inputRef}
          type="text"
          className="search-bar__input"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder="搜索文档…"
          aria-label="搜索文档"
          spellCheck={false}
        />
        {hasQuery && (
          <span className={`search-bar__count${matches.length === 0 ? " is-empty" : ""}`}>
            {count}
          </span>
        )}
      </div>

      <div className="search-bar__actions">
        <button
          type="button"
          className="icon-btn"
          onClick={prev}
          disabled={matches.length === 0}
          title="上一项 (Shift+Enter)"
          aria-label="上一项"
        >
          <ChevronUp size={16} aria-hidden />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={next}
          disabled={matches.length === 0}
          title="下一项 (Enter)"
          aria-label="下一项"
        >
          <ChevronDown size={16} aria-hidden />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={closeSearch}
          title="关闭 (Esc)"
          aria-label="关闭搜索"
        >
          <X size={16} aria-hidden />
        </button>
      </div>
    </div>
  );
}

function SearchGlyph() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
      <path d="m20 20-3.5-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
