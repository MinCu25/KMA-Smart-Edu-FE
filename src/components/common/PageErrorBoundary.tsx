import { Component, type ReactNode } from "react";
import { announce } from "../../utils/notifications";
export class PageErrorBoundary extends Component<{children:ReactNode}, {error:string}> {
  state = {error:""};
  static getDerivedStateFromError(error:Error) { return {error:error.message}; }
  componentDidCatch() {
    queueMicrotask(() =>
      announce("Không thể hiển thị trang. Hãy tải lại trang để thử lại.", "error"),
    );
  }
  render() {
    if (this.state.error) return <section className="card" role="alert">
      <h2>Không thể hiển thị trang</h2>
      <p>Giao diện gặp lỗi khi đọc dữ liệu. Hãy tải lại trang để thử lại.</p>
      <details><summary>Chi tiết lỗi</summary><pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{this.state.error}</pre></details>
      <button className="btn" onClick={()=>window.location.reload()}>Tải lại trang</button>
    </section>;
    return this.props.children;
  }
}
