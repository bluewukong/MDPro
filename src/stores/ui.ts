import { create } from "zustand";

interface UiStore {
  focusMode: boolean;
  settingsOpen: boolean;
  zoomSrc: string | null;
  toggleFocus: () => void;
  setFocusMode: (value: boolean) => void;
  setSettingsOpen: (value: boolean) => void;
  setZoomSrc: (value: string | null) => void;
}

export const useUiStore = create<UiStore>((set, get) => ({
  focusMode: false,
  settingsOpen: false,
  zoomSrc: null,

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
}));
