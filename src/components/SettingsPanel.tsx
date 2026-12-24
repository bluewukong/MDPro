import { getVersion } from "@tauri-apps/api/app";
import { Minus, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type {
  FontMode,
  LineHeightMode,
  Settings,
  ThemeMode,
  WidthMode,
} from "../shared/ipc";
import { getLatestRelease, openExternal } from "../lib/bridge";
import { useDocumentStore } from "../stores/document";
import { useSettingsStore } from "../stores/settings";
import { useUiStore } from "../stores/ui";

const REPO_URL = "https://github.com/bluewukong/MDPro";

interface Option<T extends string> {
  value: T;
  label: string;
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Option<T>[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="segmented" role="group">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={`segmented__item${option.value === value ? " is-active" : ""}`}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

const THEMES: Option<ThemeMode>[] = [
  { value: "system", label: "跟随系统" },
  { value: "light", label: "浅色" },
  { value: "dark", label: "深色" },
  { value: "sepia", label: "护眼" },
];

const LINE_HEIGHTS: Option<LineHeightMode>[] = [
  { value: "compact", label: "紧凑" },
  { value: "normal", label: "标准" },
  { value: "loose", label: "宽松" },
];

const WIDTHS: Option<WidthMode>[] = [
  { value: "narrow", label: "窄" },
  { value: "medium", label: "中" },
  { value: "wide", label: "宽" },
];

const FONTS: Option<FontMode>[] = [
  { value: "sans", label: "系统无衬线" },
  { value: "serif", label: "衬线" },
];

type UpdateStatus = "idle" | "checking" | "latest" | "available" | "error";

function parseVersion(value: string): number[] {
  return value
    .replace(/^[^\d]+/, "")
    .split(".")
    .map((part) => Number.parseInt(part, 10) || 0);
}

/** latest 版本号是否严格高于 current（忽略前导 v，按数值逐段比较）。 */
function isNewerVersion(latest: string, current: string): boolean {
  const a = parseVersion(latest);
  const b = parseVersion(current);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av > bv) return true;
    if (av < bv) return false;
  }
  return false;
}

export function SettingsPanel() {
  const settings = useSettingsStore((state) => state.settings);
  const update = useSettingsStore((state) => state.update);
  const close = useUiStore((state) => state.setSettingsOpen);
  const ref = useRef<HTMLDivElement>(null);
  const [version, setVersion] = useState("");
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>("idle");
  const [latest, setLatest] = useState<{ tag: string; url: string } | null>(
    null,
  );

  useEffect(() => {
    getVersion()
      .then(setVersion)
      .catch(() => undefined);
  }, []);

  // 打开时把焦点移入对话框，关闭卸载时还给打开前的焦点元素。
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    return () => previous?.focus?.();
  }, []);

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) close(false);
    };
    // 延后一帧，避免打开面板的点击立刻把它关掉。
    const timer = window.setTimeout(
      () => document.addEventListener("mousedown", onPointerDown),
      0,
    );
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [close]);

  const patch = (value: Partial<Settings>) => update(value);
  const stepFont = (delta: number) =>
    patch({ fontSize: Math.min(22, Math.max(14, settings.fontSize + delta)) });

  const checkUpdate = () => {
    setUpdateStatus("checking");
    getLatestRelease()
      .then((info) => {
        setLatest(info);
        setUpdateStatus(
          isNewerVersion(info.tag, version) ? "available" : "latest",
        );
      })
      .catch(() => setUpdateStatus("error"));
  };

  return (
    <div
      className="settings"
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label="设置"
      tabIndex={-1}
    >
      <div className="settings__section">外观</div>

      <div className="settings__row settings__row--stack">
        <span className="settings__label">主题</span>
        <Segmented
          value={settings.theme}
          options={THEMES}
          onChange={(theme) => patch({ theme })}
        />
      </div>

      <div className="settings__row">
        <span className="settings__label">正文字号</span>
        <div className="stepper">
          <button
            type="button"
            aria-label="减小字号"
            onClick={() => stepFont(-1)}
            disabled={settings.fontSize <= 14}
          >
            <Minus size={14} />
          </button>
          <span className="stepper__value">{settings.fontSize}</span>
          <button
            type="button"
            aria-label="增大字号"
            onClick={() => stepFont(1)}
            disabled={settings.fontSize >= 22}
          >
            <Plus size={14} />
          </button>
        </div>
      </div>

      <div className="settings__row settings__row--stack">
        <span className="settings__label">行高</span>
        <Segmented
          value={settings.lineHeight}
          options={LINE_HEIGHTS}
          onChange={(lineHeight) => patch({ lineHeight })}
        />
      </div>

      <div className="settings__row settings__row--stack">
        <span className="settings__label">内容宽度</span>
        <Segmented
          value={settings.width}
          options={WIDTHS}
          onChange={(width) => patch({ width })}
        />
      </div>

      <div className="settings__row settings__row--stack">
        <span className="settings__label">正文字体</span>
        <Segmented
          value={settings.fontFamily}
          options={FONTS}
          onChange={(fontFamily) => patch({ fontFamily })}
        />
      </div>

      <div className="settings__section">阅读行为</div>

      <div className="settings__row">
        <div className="settings__label-wrap">
          <span className="settings__label">恢复阅读位置</span>
          <span className="settings__hint">
            重新打开文档时回到上次阅读的位置；关闭后每次从文档开头显示
          </span>
        </div>
        <button
          type="button"
          className={`switch${settings.restorePosition ? " is-on" : ""}`}
          onClick={() => patch({ restorePosition: !settings.restorePosition })}
          role="switch"
          aria-checked={settings.restorePosition}
          aria-label="恢复阅读位置"
        >
          <span className="switch__knob" />
        </button>
      </div>

      <div className="settings__row">
        <div className="settings__label-wrap">
          <span className="settings__label">外部变更自动刷新</span>
          <span className="settings__hint">
            文件被修改后自动重新加载；关闭后显示“点击刷新”提示
          </span>
        </div>
        <button
          type="button"
          className={`switch${settings.autoReload ? " is-on" : ""}`}
          onClick={() => patch({ autoReload: !settings.autoReload })}
          role="switch"
          aria-checked={settings.autoReload}
          aria-label="外部变更自动刷新"
        >
          <span className="switch__knob" />
        </button>
      </div>

      <div className="settings__row">
        <div className="settings__label-wrap">
          <span className="settings__label">加载远程图片</span>
          <span className="settings__hint">
            允许加载 http(s) 远程图片；关闭时远程图片仅显示占位，避免泄露阅读行为
          </span>
        </div>
        <button
          type="button"
          className={`switch${settings.loadRemoteImages ? " is-on" : ""}`}
          onClick={() =>
            patch({ loadRemoteImages: !settings.loadRemoteImages })
          }
          role="switch"
          aria-checked={settings.loadRemoteImages}
          aria-label="加载远程图片"
        >
          <span className="switch__knob" />
        </button>
      </div>

      <div className="settings__row">
        <div className="settings__label-wrap">
          <span className="settings__label">渲染原始 HTML</span>
          <span className="settings__hint">
            {settings.renderHtml
              ? "已开启：文档中的 HTML 标签会按排版渲染；脚本、iframe、表单与事件处理器仍会被拦截"
              : "关闭时原始 HTML 按纯文本显示，表格内的 <br> 等标签会原样露出"}
          </span>
        </div>
        <button
          type="button"
          className={`switch${settings.renderHtml ? " is-on" : ""}`}
          onClick={() => {
            patch({ renderHtml: !settings.renderHtml });
            useDocumentStore.getState().reparseTabs();
          }}
          role="switch"
          aria-checked={settings.renderHtml}
          aria-label="渲染原始 HTML"
        >
          <span className="switch__knob" />
        </button>
      </div>

      <div className="settings__section">关于</div>

      <div className="settings__row">
        <span className="settings__label">当前版本</span>
        <span className="about__value">v{version || "—"}</span>
      </div>

      <div className="settings__row">
        <span className="settings__label">GitHub 仓库</span>
        <button
          type="button"
          className="btn btn--quiet about__link"
          onClick={() => void openExternal(REPO_URL)}
        >
          bluewukong/MDPro
        </button>
      </div>

      <div className="settings__row settings__row--stack">
        <div className="about__update-head">
          <button
            type="button"
            className="btn btn--quiet"
            onClick={checkUpdate}
            disabled={updateStatus === "checking"}
          >
            {updateStatus === "checking" ? "检查中…" : "检查更新"}
          </button>
        </div>
        <span className="about__status">
          {updateStatus === "latest" && "已是最新版本"}
          {updateStatus === "available" && latest && (
            <>
              发现新版本 {latest.tag}
              <button
                type="button"
                className="btn btn--quiet about__download"
                onClick={() => void openExternal(latest.url)}
              >
                前往下载
              </button>
            </>
          )}
          {updateStatus === "error" && "检查失败，请稍后重试"}
        </span>
      </div>
    </div>
  );
}
