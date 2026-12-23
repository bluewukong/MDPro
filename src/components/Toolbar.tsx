import {
  Coffee,
  FileText,
  FolderOpen,
  Monitor,
  Moon,
  PanelLeft,
  Printer,
  Search,
  Settings2,
  Sun,
} from "lucide-react";
import { printDocument } from "../reader/print";
import type { ThemeMode } from "../shared/ipc";
import { useDocumentStore } from "../stores/document";
import { useSearchStore } from "../stores/search";
import { useSettingsStore } from "../stores/settings";
import { useUiStore } from "../stores/ui";
import { SettingsPanel } from "./SettingsPanel";
import { TabBar } from "./TabBar";

const THEME_ORDER: ThemeMode[] = ["system", "light", "dark", "sepia"];

const THEME_META: Record<ThemeMode, { label: string; icon: typeof Sun }> = {
  system: { label: "跟随系统", icon: Monitor },
  light: { label: "浅色", icon: Sun },
  dark: { label: "深色", icon: Moon },
  sepia: { label: "护眼", icon: Coffee },
};

export function Toolbar() {
  const doc = useDocumentStore((state) => state.doc);
  const tabs = useDocumentStore((state) => state.tabs);
  const parsing = useDocumentStore((state) => state.parsing);
  const openViaDialog = useDocumentStore((state) => state.openViaDialog);

  const sidebarOpen = useSettingsStore((state) => state.settings.sidebarOpen);
  const theme = useSettingsStore((state) => state.settings.theme);
  const updateSettings = useSettingsStore((state) => state.update);

  const settingsOpen = useUiStore((state) => state.settingsOpen);
  const setSettingsOpen = useUiStore((state) => state.setSettingsOpen);
  const searchOpen = useSearchStore((state) => state.open);
  const openSearch = useSearchStore((state) => state.openSearch);

  const ThemeIcon = THEME_META[theme].icon;

  const cycleTheme = () => {
    const index = THEME_ORDER.indexOf(theme);
    updateSettings({ theme: THEME_ORDER[(index + 1) % THEME_ORDER.length] });
  };

  return (
    <header className="toolbar">
      <div className="toolbar__lead">
        {tabs.length > 0 ? (
          <TabBar />
        ) : (
          <div className="toolbar__doc">
            <FileText size={16} className="toolbar__icon" aria-hidden />
            <span className="toolbar__name" title={doc?.path}>
              {doc?.name ?? "MDPro"}
            </span>
          </div>
        )}
        {parsing && <span className="toolbar__status">正在渲染…</span>}
      </div>

      <div className="toolbar__actions">
        <button
          type="button"
          className={`icon-btn${sidebarOpen ? " is-on" : ""}`}
          onClick={() => updateSettings({ sidebarOpen: !sidebarOpen })}
          title={sidebarOpen ? "收起目录" : "展开目录"}
          aria-label="切换目录"
        >
          <PanelLeft size={17} aria-hidden />
        </button>

        <button
          type="button"
          className={`icon-btn${searchOpen ? " is-on" : ""}`}
          onClick={() => openSearch()}
          title="搜索 (Ctrl+F)"
          aria-label="搜索"
        >
          <Search size={17} aria-hidden />
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={cycleTheme}
          title={`主题：${THEME_META[theme].label}`}
          aria-label={`主题：${THEME_META[theme].label}`}
        >
          <ThemeIcon size={17} aria-hidden />
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={printDocument}
          title="打印 / 导出 PDF (Ctrl+P)"
          aria-label="打印"
        >
          <Printer size={17} aria-hidden />
        </button>

        <button
          type="button"
          className={`icon-btn${settingsOpen ? " is-on" : ""}`}
          onClick={() => setSettingsOpen(!settingsOpen)}
          title="设置 (Ctrl+,)"
          aria-label="设置"
        >
          <Settings2 size={17} aria-hidden />
        </button>

        <span className="toolbar__divider" aria-hidden />

        <button
          type="button"
          className="btn btn--quiet"
          onClick={() => void openViaDialog()}
          title="打开文件 (Ctrl+O)"
        >
          <FolderOpen size={16} aria-hidden />
          <span>打开</span>
        </button>
      </div>

      {settingsOpen && <SettingsPanel />}
    </header>
  );
}
