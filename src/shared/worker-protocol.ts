export interface Heading {
  id: string;
  text: string;
  level: number;
}

export interface ParseRequest {
  type: "parse";
  docId: string;
  version: number;
  markdown: string;
  /** 文件名（含扩展名），用于区分 Markdown 与 JSON 等结构化文本。 */
  fileName: string;
  /** 是否渲染原始 HTML（默认关闭，开启后主线程仍会做白名单净化）。 */
  renderHtml: boolean;
}

export interface ChunkMessage {
  type: "chunk";
  docId: string;
  version: number;
  index: number;
  html: string;
}

export interface DoneMessage {
  type: "done";
  docId: string;
  version: number;
  headings: Heading[];
  frontMatter: Record<string, unknown> | null;
  /** 非致命提示（如 JSON 解析失败回退原文），由主线程展示。 */
  notice?: string;
}

export interface ParseErrorMessage {
  type: "error";
  docId: string;
  version: number;
  message: string;
}

export type WorkerMessage = ChunkMessage | DoneMessage | ParseErrorMessage;
