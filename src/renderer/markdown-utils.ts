import { parse as parseYaml } from "yaml";

/** 单个渲染分块的目标字符上限。 */
export const CHUNK_CHAR_LIMIT = 160_000;

export function normalizeNewlines(source: string): string {
  return source.replace(/\r\n?/g, "\n");
}

export function extractFrontMatter(source: string): {
  body: string;
  meta: Record<string, unknown> | null;
} {
  if (!source.startsWith("---\n")) {
    return { body: source, meta: null };
  }
  const end = source.indexOf("\n---", 3);
  if (end === -1) {
    return { body: source, meta: null };
  }
  const raw = source.slice(4, end);
  const rest = source.slice(end + 4).replace(/^\n/, "");
  try {
    const parsed: unknown = parseYaml(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const meta = parsed as Record<string, unknown>;
      return { body: rest, meta: Object.keys(meta).length ? meta : null };
    }
  } catch {
    // front matter 解析失败时按普通正文处理。
  }
  return { body: source, meta: null };
}

export function slugify(text: string): string {
  const base = text
    .toLowerCase()
    .replace(/[\s]+/g, "-")
    .replace(/[^\p{L}\p{N}\-_]/gu, "");
  return base || "section";
}

export function uniqueSlug(text: string, used: Map<string, number>): string {
  const base = slugify(text);
  const count = used.get(base) ?? 0;
  used.set(base, count + 1);
  return count === 0 ? base : `${base}-${count}`;
}

/** 按一级标题切块；没有一级标题时按固定长度切分。 */
export function splitHtml(html: string): string[] {
  const cuts: number[] = [];
  const pattern = /<h1[\s>]/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    if (match.index > 0) cuts.push(match.index);
  }

  if (cuts.length === 0) {
    return splitByLength(html, CHUNK_CHAR_LIMIT);
  }

  const chunks: string[] = [];
  let start = 0;
  for (const cut of cuts) {
    chunks.push(html.slice(start, cut));
    start = cut;
  }
  chunks.push(html.slice(start));
  return chunks.filter((chunk) => chunk.length > 0);
}

/** 可安全作为分块边界的块级闭合标签。 */
const BLOCK_CLOSE_TAGS = [
  "</p>",
  "</pre>",
  "</table>",
  "</blockquote>",
  "</ul>",
  "</ol>",
  "</h1>",
  "</h2>",
  "</h3>",
  "</h4>",
  "</h5>",
  "</h6>",
];

/** 在 (start, end] 内寻找切分点：优先最靠后的块级闭合标签，其次换行，最后硬切。 */
function findSplitBoundary(html: string, start: number, end: number): number {
  let boundary = -1;
  for (const tag of BLOCK_CLOSE_TAGS) {
    if (end - tag.length < start) continue;
    const index = html.lastIndexOf(tag, end - tag.length);
    if (index >= start) boundary = Math.max(boundary, index + tag.length);
  }
  if (boundary > start) return boundary;

  const newline = html.lastIndexOf("\n", end - 1);
  if (newline > start) return newline + 1;

  return end;
}

export function splitByLength(html: string, limit: number): string[] {
  if (html.length <= limit) return [html];
  const chunks: string[] = [];
  let start = 0;
  while (start < html.length) {
    const end =
      html.length - start <= limit
        ? html.length
        : findSplitBoundary(html, start, start + limit);
    chunks.push(html.slice(start, end));
    start = end;
  }
  return chunks;
}
