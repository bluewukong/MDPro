import { CircleAlert } from "lucide-react";
import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/** 顶层异常边界：渲染抛错时展示可恢复的降级界面，避免整个窗口白屏。 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("界面渲染异常", error, info);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="state-page">
        <CircleAlert size={28} className="state-page__icon" aria-hidden />
        <h1 className="state-page__title">界面出现异常</h1>
        <p className="state-page__subtitle">
          {error.message || "发生未知错误，请重新加载"}
        </p>
        <div className="state-page__actions">
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => window.location.reload()}
          >
            重新加载
          </button>
        </div>
      </div>
    );
  }
}
