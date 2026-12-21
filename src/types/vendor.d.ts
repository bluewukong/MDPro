declare module "markdown-it-footnote" {
  // 该插件未自带类型声明，签名与 markdown-it 插件一致。
  const footnote: (md: unknown) => void;
  export default footnote;
}

declare module "markdown-it-task-lists" {
  // 该插件未自带类型声明；默认只读渲染（复选框禁用）。
  const taskLists: (md: unknown, options?: Record<string, unknown>) => void;
  export default taskLists;
}

declare module "markdown-it-texmath" {
  // 该插件未自带类型声明。engine 只需提供 renderToString，由 Worker 侧用占位块
  // 替代真实渲染，主线程再按需加载 KaTeX（TECH_DESIGN 2.1）。
  interface TexmathEngine {
    renderToString(
      tex: string,
      options: { displayMode?: boolean; throwOnError?: boolean },
    ): string;
  }
  interface TexmathOptions {
    engine?: TexmathEngine;
    delimiters?: string | string[];
    outerSpace?: boolean;
  }
  const texmath: (md: unknown, options?: TexmathOptions) => void;
  export default texmath;
}
