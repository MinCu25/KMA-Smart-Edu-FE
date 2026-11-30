import { Component, type ReactNode } from "react";
import { announce } from "../../utils/notifications";
import { logFrontendEvent } from "../../utils/logger";

export class PageErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    logFrontendEvent("runtime");
    queueMicrotask(() =>
      announce(
        "Hãy tải lại trang để tiếp tục.",
        "error",
        "Không thể hiển thị trang",
        { key: "frontend.renderFailure" },
      ),
    );
  }

  render() {
    if (this.state.failed)
      return (
        <section className="card">
          <h2>Không thể hiển thị trang</h2>
          <button className="btn" onClick={() => window.location.reload()}>
            Tải lại trang
          </button>
        </section>
      );
    return this.props.children;
  }
}
