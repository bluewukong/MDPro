import { create } from "zustand";
import { saveSettings } from "../lib/bridge";
import type { Settings } from "../shared/ipc";
import { DEFAULT_SETTINGS } from "../shared/ipc";

const WIDTHS: Record<Settings["width"], string> = {
  narrow: "38rem",
  medium: "46rem",
  wide: "56rem",
};

const LINE_HEIGHTS: Record<Settings["lineHeight"], string> = {
  compact: "1.55",
  normal: "1.75",
  loose: "1.95",
};

const SERIF_STACK =
  '"Source Han Serif SC", "Songti SC", "SimSun", Georgia, "Times New Roman", serif';

const SANS_STACK =
  '"Segoe UI Variable Text", "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", system-ui, sans-serif';

let persistTimer: number | undefined;
let darkQuery: MediaQueryList | null = null;

function applySettings(settings: Settings) {
  const root = document.documentElement;
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const theme =
    settings.theme === "system" ? (prefersDark ? "dark" : "light") : settings.theme;

  root.dataset.theme = theme;
  root.style.setProperty("--font-size", `${settings.fontSize}px`);
  root.style.setProperty("--line-height", LINE_HEIGHTS[settings.lineHeight]);
  root.style.setProperty("--content-width", WIDTHS[settings.width]);
  root.style.setProperty(
    "--font-read",
    settings.fontFamily === "serif" ? SERIF_STACK : SANS_STACK,
  );

  if (!darkQuery) {
    darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      const current = useSettingsStore.getState().settings;
      if (current.theme === "system") applySettings(current);
    };
    darkQuery.addEventListener("change", onChange);
  }
}

function persist(settings: Settings) {
  window.clearTimeout(persistTimer);
  persistTimer = window.setTimeout(() => {
    void saveSettings(settings).catch(() => undefined);
  }, 250);
}

interface SettingsStore {
  settings: Settings;
  loaded: boolean;
  init: (settings: Settings) => void;
  update: (patch: Partial<Settings>) => void;
  replace: (settings: Settings) => void;
}

export const useSettingsStore = create<SettingsStore>((set, get) => ({
  settings: DEFAULT_SETTINGS,
  loaded: false,

  init(settings) {
    const merged = { ...DEFAULT_SETTINGS, ...settings };
    applySettings(merged);
    set({ settings: merged, loaded: true });
  },

  update(patch) {
    const next = { ...get().settings, ...patch };
    applySettings(next);
    set({ settings: next });
    persist(next);
  },

  replace(settings) {
    const merged = { ...DEFAULT_SETTINGS, ...settings };
    applySettings(merged);
    set({ settings: merged });
    persist(merged);
  },
}));
