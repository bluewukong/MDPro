import { create } from "zustand";

interface UiStore {
  focusMode: boolean;
  settingsOpen: boolean;
  zoomSrc: string | null;
  /** 文档内链接跳转携带的锚点：新文档渲染完成后滚动到该位置。 */
  pendingAnchor: string | null;
  toggleFocus: () => void;
  setFocusMode: (value: boolean) => void;
  setSettingsOpen: (value: boolean) => void;
  setZoomSrc: (value: string | null) => void;
  setPendingAnchor: (value: string | null) => void;
}

export const useUiStore = create<UiStore>((set, get) => ({
  focusMode: false,
  settingsOpen: false,
  zoomSrc: null,
  pendingAnchor: null,

  toggleFocus() {
    set({ focusMode: !get().focusMode, settingsOpen: false });
  },

  setFocusMode(value) {
    set({ focusMode: value });
  },

  setSettingsOpen(value) {
    set({ settingsOpen: value });
  },

  setZoomSrc(value) {
    set({ zoomSrc: value });
  },

  setPendingAnchor(value) {
    set({ pendingAnchor: value });
  },
}));
