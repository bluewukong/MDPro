import { describe, expect, it } from "vitest";
import {
  extractFrontMatter,
  slugify,
  splitByLength,
  splitHtml,
  uniqueSlug,
} from "./markdown-utils";

describe("extractFrontMatter", () => {
  it("解析 YAML front matter 并剥离正文", () => {
    const source = "---\ntitle: Hello\ntags:\n  - a\n---\n# Body";
    const { body, meta } = extractFrontMatter(source);
    expect(meta).toEqual({ title: "Hello", tags: ["a"] });
    expect(body).toBe("# Body");
  });

  it("没有 front matter 时原样返回", () => {
    const source = "# Title\n\ntext";
    expect(extractFrontMatter(source)).toEqual({ body: source, meta: null });
  });

  it("非对象或无法解析的 front matter 按普通正文处理", () => {
    const listSource = "---\n- a\n- b\n---\nbody";
    expect(extractFrontMatter(listSource)).toEqual({
      body: listSource,
      meta: null,
    });
    const broken = "---\ntitle: [unclosed\n---\nbody";
    expect(extractFrontMatter(broken).meta).toBeNull();
  });
});

describe("slugify / uniqueSlug", () => {
  it("生成小写、空格转连字符的锚点", () => {
    expect(slugify("Hello, World!")).toBe("hello-world");
    expect(slugify("中文 标题")).toBe("中文-标题");
    expect(slugify("@@@")).toBe("section");
  });

  it("重复标题追加递增序号", () => {
    const used = new Map<string, number>();
    expect(uniqueSlug("Intro", used)).toBe("intro");
    expect(uniqueSlug("Intro", used)).toBe("intro-1");
    expect(uniqueSlug("Intro", used)).toBe("intro-2");
  });
});

describe("splitByLength", () => {
  it("优先在块级闭合标签处切分，不把表格拆开", () => {
    const table = "<table><tr><td>short</td></tr></table>";
    const html = `<p>${"a".repeat(30)}</p>${table}<p>tail</p>`;
    const chunks = splitByLength(html, 60);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.join("")).toBe(html);
    expect(chunks.some((c) => c.includes("<table>") && c.includes("</table>"))).toBe(
      true,
    );
    for (const chunk of chunks) {
      // 每个分块内不应出现被截断的表格标签。
      if (chunk.includes("<table>")) expect(chunk).toContain("</table>");
    }
  });

  it("未超过上限时返回单个分块", () => {
    const html = "<p>short</p>";
    expect(splitByLength(html, 60)).toEqual([html]);
  });
});

describe("splitHtml", () => {
  it("按一级标题切块", () => {
    const html = "<h1>A</h1><p>one</p><h1>B</h1><p>two</p>";
    const chunks = splitHtml(html);
    expect(chunks).toHaveLength(2);
    expect(chunks[0].startsWith("<h1>A</h1>")).toBe(true);
    expect(chunks[1].startsWith("<h1>B</h1>")).toBe(true);
    expect(chunks.join("")).toBe(html);
  });
});
