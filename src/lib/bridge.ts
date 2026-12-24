import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type {
  BootstrapState,
  DirEntryInfo,
  DocumentPayload,
  ReadingPosition,
  RecentItem,
  Settings,
} from "../shared/ipc";
import {
  INI_EXTS,
  JSON_EXTS,
  MARKDOWN_EXTS,
  TOML_EXTS,
  VIEWABLE_EXTS,
  XML_EXTS,
  YAML_EXTS,
} from "../shared/formats";

export async function openDocument(
  path: string,
  forceEncoding?: string,
): Promise<DocumentPayload> {
  return invoke<DocumentPayload>("open_document", {
    path,
    forceEncoding: forceEncoding ?? null,
  });
}

export async function pickMarkdownFile(): Promise<string | null> {
  const selected = await open({
    multiple: false,
    directory: false,
    filters: [
      {
        name: "所有支持的文档",
        extensions: [...VIEWABLE_EXTS],
      },
      {
        name: "Markdown",
        extensions: [...MARKDOWN_EXTS],
      },
      {
        name: "JSON",
        extensions: [...JSON_EXTS],
      },
      {
        name: "YAML",
        extensions: [...YAML_EXTS],
      },
      {
        name: "XML",
        extensions: [...XML_EXTS],
      },
      {
        name: "配置 (TOML / INI)",
        extensions: [...TOML_EXTS, ...INI_EXTS],
      },
    ],
  });
  return typeof selected === "string" ? selected : null;
}

export async function openExternal(url: string): Promise<void> {
  return invoke("open_external", { url });
}

/** 查询 GitHub 最新发布版本，供「关于」面板检查更新。 */
export async function getLatestRelease(): Promise<{
  tag: string;
  url: string;
}> {
  return invoke("get_latest_release");
}

export async function getBootstrapState(): Promise<BootstrapState> {
  return invoke<BootstrapState>("get_bootstrap_state");
}

export async function saveSettings(settings: Settings): Promise<Settings> {
  return invoke<Settings>("save_settings", { settings });
}

export async function saveReadingState(
  path: string,
  position: ReadingPosition,
): Promise<void> {
  return invoke("save_reading_state", {
    path,
    anchorId: position.anchorId,
    offset: position.offset,
    percent: position.percent,
  });
}

export async function removeRecent(path: string): Promise<RecentItem[]> {
  return invoke<RecentItem[]>("remove_recent", { path });
}

/** 关闭标签后释放文档目录的 asset 访问许可（后端按目录引用计数回收）。 */
export async function releaseDocumentDir(dir: string): Promise<void> {
  return invoke("release_document_dir", { dir });
}

/** 开始监视指定文档的父目录变更（TECH_DESIGN 5.6）。 */
export async function startWatch(
  docId: string,
  path: string,
  expected?: { mtime: number; size: number },
): Promise<void> {
  return invoke("start_watch", {
    docId,
    path,
    expectedMtime: expected?.mtime ?? null,
    expectedSize: expected?.size ?? null,
  });
}

/** 停止当前文档监视；切换/关闭文档时调用。 */
export async function stopWatch(): Promise<void> {
  return invoke("stop_watch");
}

/** 外部变更后重读文档，返回携带新 version 的载荷。 */
export async function reloadDocument(
  docId: string,
  reason?: string,
): Promise<DocumentPayload> {
  return invoke<DocumentPayload>("reload_document", {
    docId,
    reason: reason ?? null,
  });
}

/** 列出目录下的子目录与 Markdown 文件，供侧栏资源管理器展示。 */
export async function listDirectory(dir: string): Promise<DirEntryInfo[]> {
  return invoke<DirEntryInfo[]>("list_directory", { dir });
}

export { convertFileSrc };
