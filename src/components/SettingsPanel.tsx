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
import { useSettingsStore } from "../stores/settings";
import { useUiStore } from "../stores/ui";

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

export function SettingsPanel() {
  const settings = useSettingsStore((state) => state.settings);
  const update = useSettingsStore((state) => state.update);
  const close = useUiStore((state) => state.setSettingsOpen);
  const ref = useRef<HTMLDivElement>(null);
  const [version, setVersion] = useState("");

  useEffect(() => {
    getVersion()
      .then(setVersion)
      .catch(() => undefined);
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

  return (
    <div className="settings" ref={ref} role="dialog" aria-label="设置">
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

      <div className="settings__footer">
        <span className="settings__version">
          MDPro{version ? ` v${version}` : ""}
        </span>
        <span className="settings__hint">设置即时生效，并自动保存</span>
      </div>
    </div>
  );
}
