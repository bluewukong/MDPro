/**
 * 应用内可阅读的文档格式定义，与 Rust 侧 `fs::path::VIEWABLE_EXTS` 保持一致。
 */

export const MARKDOWN_EXTS = ["md", "markdown", "mdown", "mkd", "mkdn"] as const;
export const JSON_EXTS = ["json", "jsonc", "jsonl"] as const;
export const YAML_EXTS = ["yaml", "yml"] as const;
export const XML_EXTS = [
  "xml",
  "xsd",
  "xsl",
  "xslt",
  "plist",
  "xaml",
  "csproj",
  "props",
  "targets",
  "nuspec",
] as const;
export const INI_EXTS = ["ini", "cfg", "conf", "properties"] as const;
export const TOML_EXTS = ["toml"] as const;

export const STRUCTURED_EXTS = [
  ...JSON_EXTS,
  ...YAML_EXTS,
  ...XML_EXTS,
  ...INI_EXTS,
  ...TOML_EXTS,
] as const;
export const VIEWABLE_EXTS = [...MARKDOWN_EXTS, ...STRUCTURED_EXTS];

export type StructuredFormat = "json" | "jsonc" | "jsonl" | "yaml" | "xml" | "ini" | "toml";

const FORMAT_BY_EXT: Record<string, StructuredFormat> = {
  json: "json",
  jsonc: "jsonc",
  jsonl: "jsonl",
  yaml: "yaml",
  yml: "yaml",
  xml: "xml",
  xsd: "xml",
  xsl: "xml",
  xslt: "xml",
  plist: "xml",
  xaml: "xml",
  csproj: "xml",
  props: "xml",
  targets: "xml",
  nuspec: "xml",
  ini: "ini",
  cfg: "ini",
  conf: "ini",
  properties: "ini",
  toml: "toml",
};

export function extensionOf(path: string): string {
  const base = path.split(/[\\/]/).pop() ?? "";
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
}

export function isViewablePath(path: string): boolean {
  const ext = extensionOf(path);
  return (VIEWABLE_EXTS as readonly string[]).includes(ext);
}

/** 结构化文本格式；不属于该类的文档返回 null，按 Markdown 渲染。 */
export function detectStructuredFormat(fileName: string): StructuredFormat | null {
  return FORMAT_BY_EXT[extensionOf(fileName)] ?? null;
}
