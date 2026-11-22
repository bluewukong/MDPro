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
}

export interface ParseErrorMessage {
  type: "error";
  docId: string;
  version: number;
  message: string;
}

export type WorkerMessage = ChunkMessage | DoneMessage | ParseErrorMessage;
