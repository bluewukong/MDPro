import { describe, expect, it } from "vitest";
import MarkdownIt from "markdown-it";
import {
  ALERT_DEFAULT_TITLES,
  installGithubAlerts,
  parseAlertFirstLine,
} from "./github-alerts";

describe("parseAlertFirstLine", () => {
  it("识别全部 5 种类型并返回默认标题", () => {
    for (const type of Object.keys(ALERT_DEFAULT_TITLES) as Array<
      keyof typeof ALERT_DEFAULT_TITLES
    >) {
      expect(parseAlertFirstLine(`[!${type.toUpperCase()}]`)).toEqual({
        type,
        title: ALERT_DEFAULT_TITLES[type],
      });
    }
  });

  it("大小写不敏感", () => {
    expect(parseAlertFirstLine("[!Caution]")?.type).toBe("caution");
    expect(parseAlertFirstLine("[!nOtE]")?.type).toBe("note");
  });

  it("首行标记后的文本作为自定义标题", () => {
    expect(parseAlertFirstLine("[!TIP] 自定义标题")).toEqual({
      type: "tip",
      title: "自定义标题",
    });
  });

  it("允许标记前有空白", () => {
    expect(parseAlertFirstLine("   [!NOTE]")?.type).toBe("note");
  });

  it("未知类型返回 null", () => {
    expect(parseAlertFirstLine("[!FOO]")).toBeNull();
    expect(parseAlertFirstLine("普通文本")).toBeNull();
    expect(parseAlertFirstLine("[!NOTE")).toBeNull();
  });
});

describe("installGithubAlerts 渲染集成", () => {
  const render = (src: string) => {
    const md = new MarkdownIt();
    installGithubAlerts(md);
    return md.render(src);
  };

  it("note 渲染为带标题的 callout 结构", () => {
    const html = render("> [!NOTE]\n> 这是一条提示");
    expect(html).toContain('<blockquote class="callout callout--note">');
    expect(html).toContain('<div class="callout__title">Note</div>');
    expect(html).toContain("<p>这是一条提示</p>");
  });

  it("自定义标题覆盖默认标题", () => {
    const html = render("> [!IMPORTANT] 关键结论\n> 正文");
    expect(html).toContain('<div class="callout__title">关键结论</div>');
    expect(html).toContain("callout--important");
  });

  it("仅有标题无正文时不输出空段落", () => {
    const html = render("> [!WARNING]");
    expect(html).toContain("callout__title");
    expect(html).not.toContain("<p>");
  });

  it("多段落正文完整保留", () => {
    const html = render("> [!NOTE]\n> 第一段\n>\n> 第二段");
    expect(html).toContain("<p>第一段</p>");
    expect(html).toContain("<p>第二段</p>");
  });

  it("正文行内格式（粗体/代码）保留", () => {
    const html = render("> [!NOTE]\n> **粗体** 与 `code`");
    expect(html).toContain("<strong>粗体</strong>");
    expect(html).toContain("<code>code</code>");
  });

  it("非 alert 的引用块不受影响", () => {
    const html = render("> 这是普通引用");
    expect(html).toBe("<blockquote>\n<p>这是普通引用</p>\n</blockquote>\n");
  });

  it("未知类型降级为普通引用", () => {
    const html = render("> [!INVALID]\n> 文本");
    expect(html).not.toContain("callout");
    expect(html).toContain("<blockquote>");
  });

  it("标题中的 HTML 被转义，避免注入", () => {
    const html = render("> [!NOTE] <script>x</script>");
    expect(html).toContain("&lt;script&gt;x&lt;/script&gt;");
    expect(html).not.toContain("<script>");
  });
});
