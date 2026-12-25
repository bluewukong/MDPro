export interface DocumentPayload {
  id: string;
  path: string;
  dir: string;
  name: string;
  content: string;
  encoding: string;
  size: number;
  modifiedAt: number;
  version: number;
  /** 内置示例文档：不读磁盘、不监视、不进最近记录、不记阅读位置。 */
  sample?: boolean;
}

export interface AppError {
  code: string;
  message: string;
}

export type ThemeMode = "system" | "light" | "dark" | "sepia";
export type LineHeightMode = "compact" | "normal" | "loose";
export type WidthMode = "narrow" | "medium" | "wide";
export type FontMode = "sans" | "serif";

export interface Settings {
  theme: ThemeMode;
  fontSize: number;
  lineHeight: LineHeightMode;
  width: WidthMode;
  fontFamily: FontMode;
  restorePosition: boolean;
  autoReload: boolean;
  loadRemoteImages: boolean;
  renderHtml: boolean;
  sidebarOpen: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: "system",
  fontSize: 16,
  lineHeight: "normal",
  width: "medium",
  fontFamily: "sans",
  restorePosition: true,
  autoReload: true,
  loadRemoteImages: false,
  renderHtml: false,
  sidebarOpen: true,
};

export interface RecentItem {
  path: string;
  name: string;
  dir: string;
  openedAt: number;
  missing: boolean;
}

export interface ReadingPosition {
  anchorId: string | null;
  offset: number;
  percent: number;
  updatedAt: number;
}

export interface BootstrapState {
  settings: Settings;
  recent: RecentItem[];
  positions: Record<string, ReadingPosition>;
}

/** 侧栏资源管理器的目录条目。 */
export interface DirEntryInfo {
  name: string;
  path: string;
  isDir: boolean;
  isViewable: boolean;
}

export function toAppError(error: unknown): AppError {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    "message" in error
  ) {
    const { code, message } = error as { code: unknown; message: unknown };
    return { code: String(code), message: String(message) };
  }
  return { code: "io_error", message: String(error ?? "未知错误") };
}
