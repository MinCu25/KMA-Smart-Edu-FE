/** Auto-follow only while the reader stays at the end of the conversation. */
export function createAdvisorScroll(messages: HTMLElement, indicator: HTMLElement) {
  let following = true;
  let streaming = false;
  let previousTop = messages.scrollTop;
  let touchY: number | undefined;

  const atBottom = () =>
    messages.scrollHeight - messages.clientHeight - messages.scrollTop <= 1;

  function update() {
    indicator.hidden = atBottom();
    indicator.setAttribute("data-streaming", String(streaming));
    indicator.setAttribute(
      "aria-label",
      streaming
        ? "AI đang trả lời. Cuộn xuống và theo dõi phản hồi mới nhất"
        : "Cuộn xuống phản hồi mới nhất",
    );
  }

  function pause() {
    following = false;
  }

  function scroll() {
    if (following) {
      messages.scrollTo({ top: messages.scrollHeight, behavior: "instant" });
      previousTop = messages.scrollTop;
    }
    update();
  }

  function follow() {
    following = true;
    scroll();
  }

  messages.addEventListener("scroll", () => {
    // Even a small upward movement is intentional; do not wait for a large threshold.
    // Closing a tool panel can clamp scrollTop; that is not a request to stop following.
    if (atBottom()) following = true;
    else if (messages.scrollTop < previousTop - 1) pause();
    previousTop = messages.scrollTop;
    update();
  }, { passive: true });
  messages.addEventListener("wheel", (event) => {
    if (event.deltaY < 0 && !event.ctrlKey) pause();
  }, { passive: true });
  messages.addEventListener("touchstart", (event) => {
    touchY = event.touches[0]?.clientY;
  }, { passive: true });
  messages.addEventListener("touchmove", (event) => {
    const nextY = event.touches[0]?.clientY;
    if (nextY !== undefined && touchY !== undefined && nextY > touchY) pause();
    touchY = nextY;
  }, { passive: true });
  messages.addEventListener("keydown", (event) => {
    if (["ArrowUp", "PageUp", "Home"].includes(event.key)
      || (event.key === " " && event.shiftKey)) pause();
  });
  indicator.addEventListener("click", follow);
  update();

  return {
    scroll,
    follow,
    setStreaming(value: boolean) {
      streaming = value;
      update();
    },
  };
}
