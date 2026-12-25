import { create } from "zustand";

/** 图片预览层的目标：本地图片 URL，或 Mermaid 图表的内联 SVG。 */
export type ZoomTarget =
  | { kind: "image"; src: string }
  | { kind: "svg"; html: string };

interface UiStore {
  focusMode: boolean;
  settingsOpen: boolean;
  zoomSrc: ZoomTarget | null;
  /** 文档内链接跳转携带的锚点：新文档渲染完成后滚动到该位置。 */
  pendingAnchor: string | null;
  /** 当前鼠标悬停的链接实际目标（状态栏展示），无悬停时为 null。 */
  hoveredLink: string | null;
  toggleFocus: () => void;
  setFocusMode: (value: boolean) => void;
  setSettingsOpen: (value: boolean) => void;
  setZoomSrc: (value: ZoomTarget | null) => void;
  setPendingAnchor: (value: string | null) => void;
  setHoveredLink: (value: string | null) => void;
}

export const useUiStore = create<UiStore>((set, get) => ({
  focusMode: false,
  settingsOpen: false,
  zoomSrc: null,
  pendingAnchor: null,
  hoveredLink: null,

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

  setHoveredLink(value) {
    set({ hoveredLink: value });
  },
}));
