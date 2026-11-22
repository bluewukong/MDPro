import { create } from "zustand";
import {
  findMatches,
  getActiveIndex,
  type Match,
} from "../reader/search";
import { scrollMatchIntoView } from "../reader/highlight";

interface SearchState {
  open: boolean;
  query: string;
  matches: Match[];
  currentIndex: number;
  total: number;
  truncated: boolean;
  /** 每次打开搜索时自增，驱动输入框重新聚焦。 */
  focusNonce: number;
  openSearch: () => void;
  closeSearch: () => void;
  setQuery: (value: string) => void;
  /** 文档内容/版本变化后，用当前查询词重新计算命中。 */
  recompute: () => void;
  next: () => void;
  prev: () => void;
}

const DEBOUNCE_MS = 200;
let debounceTimer: number | undefined;

export const useSearchStore = create<SearchState>((set, get) => {
  function runSearch() {
    const { query } = get();
    const index = getActiveIndex();
    if (!index || !query.trim()) {
      set({ matches: [], total: 0, truncated: false, currentIndex: -1 });
      return;
    }
    const { matches, truncated } = findMatches(index, query);
    const prevCurrent = get().currentIndex;
    const currentIndex =
      matches.length === 0
        ? -1
        : prevCurrent >= 0 && prevCurrent < matches.length
          ? prevCurrent
          : 0;
    set({ matches, total: matches.length, truncated, currentIndex });
  }

  return {
    open: false,
    query: "",
    matches: [],
    currentIndex: -1,
    total: 0,
    truncated: false,
    focusNonce: 0,

    openSearch() {
      set((state) => ({
        open: true,
        focusNonce: state.focusNonce + 1,
      }));
    },

    closeSearch() {
      window.clearTimeout(debounceTimer);
      set({ open: false, query: "", matches: [], total: 0, currentIndex: -1, truncated: false });
    },

    setQuery(value) {
      set({ query: value });
      window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => runSearch(), DEBOUNCE_MS);
    },

    recompute() {
      window.clearTimeout(debounceTimer);
      runSearch();
    },

    next() {
      const { matches, currentIndex } = get();
      if (matches.length === 0) return;
      const next = (currentIndex + 1) % matches.length;
      set({ currentIndex: next });
      const index = getActiveIndex();
      if (index) scrollMatchIntoView(index, matches[next]);
    },

    prev() {
      const { matches, currentIndex } = get();
      if (matches.length === 0) return;
      const prev = (currentIndex - 1 + matches.length) % matches.length;
      set({ currentIndex: prev });
      const index = getActiveIndex();
      if (index) scrollMatchIntoView(index, matches[prev]);
    },
  };
});
