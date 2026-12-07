import assert from "node:assert/strict";
import { build } from "esbuild";
import { runInNewContext } from "node:vm";

type AdvisorExports = Pick<
  typeof import("../src/pages/student/advisor/response"),
  "createAdvisorActivity"
> &
  Pick<
    typeof import("../src/pages/student/advisor/live-cards"),
    "createAdvisorSources" | "finish"
  >;

const {
  outputFiles: [compiled],
} = await build({
  stdin: {
    contents:
      'export { createAdvisorActivity } from "./src/pages/student/advisor/response.ts";' +
      'export { createAdvisorSources, finish } from "./src/pages/student/advisor/live-cards.ts";',
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  platform: "node",
  format: "cjs",
});

abstract class TestNode {
  parent?: TestElement;

  constructor(readonly nodeName: string) {}

  get parentNode() {
    return this.parent;
  }
  get nodeValue(): string | null {
    return null;
  }
  abstract get textContent(): string;

  replaceWith(node: TestNode) {
    this.parent?.insertBefore(node, this);
    this.remove();
  }

  remove() {
    if (!this.parent) return;
    this.parent.nodes.splice(this.parent.nodes.indexOf(this), 1);
    this.parent = undefined;
  }
}

class TestText extends TestNode {
  constructor(public data: string) {
    super("#text");
  }
  get textContent() {
    return this.data;
  }
  get nodeValue() {
    return this.data;
  }
  set nodeValue(value: string) {
    this.data = value;
  }
}

class TestElement extends TestNode {
  constructor(readonly localName: string) {
    super(localName);
  }
  nodes: TestNode[] = [];
  attributes = new Map<string, string>();
  id = "";
  className = "";
  classList = {
    add: (name: string) => {
      this.className += " " + name;
    },
  };
  listeners = new Map<string, () => void>();
  html = "";
  isOpen = false;

  get childNodes() {
    return this.nodes;
  }
  get children() {
    return this.nodes.filter((node) => node instanceof TestElement);
  }
  get firstElementChild() {
    return this.children[0];
  }
  get lastElementChild() {
    return this.children.at(-1);
  }
  get textContent() {
    return this.nodes.map((node) => node.textContent).join("");
  }
  set textContent(text: string) {
    this.replaceChildren(new TestText(text));
  }
  get innerHTML() {
    return this.html;
  }
  set innerHTML(html: string) {
    this.replaceChildren();
    this.html = html;
  }
  get open() {
    return this.isOpen;
  }
  set open(open: boolean) {
    this.isOpen = open;
    this.listeners.get("toggle")?.();
  }

  append(...children: (TestNode | string)[]) {
    for (const child of children) {
      if (child instanceof TestElement && child.localName === "#fragment") {
        this.append(...child.nodes);
      } else {
        const node = typeof child === "string" ? new TestText(child) : child;
        node.remove();
        node.parent = this;
        this.nodes.push(node);
      }
    }
  }
  insertBefore(node: TestNode, reference: TestNode | null) {
    if (!reference) {
      this.append(node);
      return;
    }
    node.remove();
    node.parent = this;
    this.nodes.splice(this.nodes.indexOf(reference), 0, node);
  }
  replaceChildren(...children: (TestNode | string)[]) {
    for (const node of this.nodes) node.parent = undefined;
    this.nodes = [];
    this.html = "";
    this.append(...children);
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }
  getAttribute(name: string) {
    return this.attributes.get(name);
  }
  removeAttribute(name: string) {
    this.attributes.delete(name);
  }
  addEventListener(type: string, callback: () => void) {
    this.listeners.set(type, callback);
  }
  matches(selector: string) {
    return selector.split(", ").includes(this.localName);
  }
  insertAdjacentHTML(_position: string, html: string) {
    this.html += html;
  }
}

class TestOrderedList extends TestElement {}

function setup() {
  const timers = new Map<
    number,
    {
      callback: () => void;
      at: number;
      recurring: boolean;
      delay: number;
    }
  >();
  let now = 0;
  let nextTimerId = 0;
  function schedule(callback: () => void, delay: number, recurring = false) {
    const timerId = ++nextTimerId;
    timers.set(timerId, { callback, at: now + delay, recurring, delay });
    return timerId;
  }
  const advisor = runInNewContext(compiled.text + "\nmodule.exports", {
    module: { exports: {} },
    document: {
      createTextNode: (data: string) => new TestText(data),
      createElement: (tag: string) =>
        tag === "ol" ? new TestOrderedList(tag) : new TestElement(tag),
      createDocumentFragment: () => new TestElement("#fragment"),
    },
    HTMLOListElement: TestOrderedList,
    performance: { now: () => now },
    setTimeout: schedule,
    setInterval: (callback: () => void, delay: number) =>
      schedule(callback, delay, true),
    clearTimeout: (id: number) => timers.delete(id),
    clearInterval: (id: number) => timers.delete(id),
  }) as AdvisorExports;
  // The VM uses the test DOM above in place of browser nodes.
  const createActivity = (
    target: TestElement,
    messageId: string,
    onUpdate: () => void,
  ) =>
    advisor.createAdvisorActivity(
      target as unknown as HTMLElement,
      messageId,
      onUpdate,
    );
  const container = new TestElement("div");
  return {
    container,
    activity: createActivity(container, "first-message", () => {}),
    createSources: (footer: TestElement, settled = () => {}) =>
      advisor.createAdvisorSources(
        footer as unknown as HTMLElement,
        () => {},
        settled,
      ),
    createActivity,
    finish: advisor.finish,
    get timerCount() {
      return timers.size;
    },
    advanceTo(time: number) {
      assert(time >= now);
      while (true) {
        const next = [...timers.entries()]
          .filter(([, timer]) => timer.at <= time)
          .sort((left, right) => left[1].at - right[1].at)[0];
        if (!next) break;
        const [id, timer] = next;
        now = timer.at;
        if (timer.recurring) timer.at += timer.delay;
        else timers.delete(id);
        timer.callback();
      }
      now = time;
    },
  };
}

const stepsOf = (group: TestElement) =>
  group.children[1].firstElementChild.children;
const ordered = setup();
const activity = ordered.activity;
const firstGroup = ordered.container.firstElementChild;
const firstStep = stepsOf(firstGroup)[0];

assert.equal(firstGroup.firstElementChild.textContent, "Đang xử lý 0s");
assert.equal(
  firstGroup.firstElementChild.getAttribute("aria-expanded"),
  "true",
);
assert.equal(firstStep.textContent, "Đang chờ trợ lý...");
assert.equal(firstStep.lastElementChild?.getAttribute("aria-hidden"), "true");

activity.startAnalysis();
assert.equal(stepsOf(firstGroup)[0], firstStep);
assert.equal(firstStep.textContent, "Đang phân tích yêu cầu...");
firstGroup.open = false;
ordered.advanceTo(2100);
assert.equal(firstGroup.firstElementChild.textContent, "Đang xử lý 2s");
assert.equal(
  firstGroup.firstElementChild.getAttribute("aria-expanded"),
  "false",
);
firstGroup.open = true;

activity.showPreview("Mình sẽ kiểm ", false);
const intro = ordered.container.children[1];
const introId = intro.id;
const introLine = intro.firstElementChild;
const introDots = introLine.lastElementChild;
activity.showPreview("tra 📚!", false);
assert.equal(ordered.container.children[1], intro);
assert.equal(intro.textContent, "Mình sẽ kiểm tra 📚!...");
assert.equal(intro.firstElementChild, introLine);
assert.equal(introLine.lastElementChild, introDots);
assert.equal(firstGroup.open, false);
assert.equal(firstGroup.firstElementChild.textContent, "Xử lý hoàn tất");
assert.equal(firstStep.textContent, "Đang phân tích yêu cầu.");
assert.equal(ordered.timerCount, 0);
activity.showPreview("", true);
assert.equal(intro.textContent, "Mình sẽ kiểm tra 📚!");

activity.startTool("knowledge-1", "Đang tra cứu tài liệu học vụ… ");
const tools = ordered.container.children[2];
activity.finishTool("knowledge-1");
assert.equal(stepsOf(tools)[0].textContent, "Đang tra cứu tài liệu học vụ.");
assert.equal(tools.open, true);
activity.startTool("knowledge-2", "Đang kiểm tra nguồn...");
activity.finishTool("knowledge-2", "Nguồn tạm thời không khả dụng");
assert.equal(
  stepsOf(tools)[1].textContent,
  "Đang kiểm tra nguồn · Nguồn tạm thời không khả dụng.",
);
assert.equal(ordered.container.children.length, 3);

activity.showPreview("Điều kiện ban đầu", false);
const clarification = ordered.container.children[3];
activity.showPreview("*", true);
activity.showPreview("*Điều kiện", false);
assert.equal(clarification.textContent, "**Điều kiện...");
activity.showPreview("*", false);
assert.equal(clarification.textContent, "**Điều kiện*...");
activity.showPreview("* tiếp theo:", false);
assert.equal(ordered.container.children[3], clarification);
assert.equal(
  clarification.firstElementChild.firstElementChild.localName,
  "strong",
);

activity.showSynthesis("Đang tổng hợp câu trả lời");
const synthesis = ordered.container.children[4];
activity.showPreview("1. Kiểm tra kết quả\n2. Liên hệ phòng đào tạo.", false);
const conclusion = ordered.container.children[5];
activity.beginVerification();
activity.appendVerifiedText("Nội dung BE phát lại");
activity.complete("Nội dung đã lưu ở backend.");
assert.deepEqual(ordered.container.children, [
  firstGroup,
  intro,
  tools,
  clarification,
  synthesis,
  conclusion,
]);
assert.equal(intro.id, introId);
assert.equal(intro.firstElementChild, introLine);
assert.deepEqual(
  ordered.container.children.map((block) => block.localName),
  ["details", "div", "details", "div", "details", "div"],
);
assert(
  ordered.container.children
    .filter((block) => block.localName === "details")
    .every((group) => !group.open),
);
assert.equal(conclusion.firstElementChild.localName, "ol");
assert.equal(
  conclusion.firstElementChild.lastElementChild?.textContent,
  "Liên hệ phòng đào tạo.",
);
assert.equal(ordered.timerCount, 0);
tools.open = true;
assert.equal(clarification.textContent, "Điều kiện tiếp theo:");
assert.equal(
  activity.streamedText,
  "Mình sẽ kiểm tra 📚!\n\n**Điều kiện** tiếp theo:\n\n1. Kiểm tra kết quả\n2. Liên hệ phòng đào tạo.",
);

// Sự kiện hoàn thành đến muộn chỉ cập nhật nhóm chứa đúng toolCallId.
const overlapping = setup();
overlapping.activity.startTool("previous", "Đang tra cứu");
const earlier = overlapping.container.firstElementChild;
overlapping.activity.showPreview("**Đã có một phần kết quả.", false);
const unfinishedText = overlapping.container.lastElementChild;
assert.ok(unfinishedText);
overlapping.activity.startTool("later", "Đang đối chiếu");
assert.equal(unfinishedText.textContent, "**Đã có một phần kết quả.");
const later = overlapping.container.lastElementChild;
assert.ok(later);
overlapping.activity.finishTool("previous");
assert.equal(earlier.firstElementChild.textContent, "Xử lý hoàn tất");
assert.equal(later.firstElementChild.textContent, "Đang xử lý 0s");
assert.equal(stepsOf(later)[0].textContent, "Đang đối chiếu...");
overlapping.activity.interrupt();
overlapping.activity.discardPreviews();
assert.equal(later.firstElementChild.textContent, "Xử lý gián đoạn");
assert.equal(stepsOf(later)[0].textContent, "Đang đối chiếu · Chưa hoàn tất.");
assert.deepEqual(overlapping.container.children, [earlier, later]);
assert.equal(overlapping.timerCount, 0);

// Nếu không có bản xem trước hoặc tool, dùng văn bản đã hậu kiểm ngay khi nhận.
const confirmed = setup();
confirmed.activity.startAnalysis();
confirmed.activity.showPreview("", true);
confirmed.activity.showPreview(" ", false);
assert.equal(confirmed.container.children.length, 1);
confirmed.activity.beginVerification();
confirmed.activity.appendVerifiedText("Thông tin 🎓 đã");
const verifiedBlock = confirmed.container.lastElementChild;
assert.ok(verifiedBlock);
assert.equal(verifiedBlock.textContent, "Thông tin 🎓 đã...");
confirmed.activity.interrupt();
confirmed.activity.complete("Thông tin 🎓 đã đối chiếu?");
assert.equal(confirmed.container.lastElementChild, verifiedBlock);
assert.equal(verifiedBlock.textContent, "Thông tin 🎓 đã đối chiếu?");
assert.equal(confirmed.timerCount, 0);

// Markdown đóng hợp lệ xuất hiện ngay trong text.delta, không cần đợi kết thúc lượt.
const markdown = setup();
const markdownText = markdown.activity;
markdownText.appendVerifiedText("# Lộ trình\r");
const markdownBlock = markdown.container.lastElementChild;
assert.ok(markdownBlock);
const heading = markdownBlock.firstElementChild;
markdownText.appendVerifiedText("\n\n**Học lại** và *đăng ký");
const paragraph = markdownBlock.lastElementChild;
assert.ok(paragraph);
const bold = paragraph.firstElementChild;
assert.equal(bold.localName, "strong");
assert.equal(paragraph.textContent, "Học lại và *đăng ký...");
markdownText.appendVerifiedText("*; `**mã**");
assert.equal(paragraph.children[1].localName, "em");
assert.equal(paragraph.textContent, "Học lại và đăng ký; `**mã**...");
markdownText.appendVerifiedText("` và **chưa đóng\\**");
assert.equal(paragraph.children[2].localName, "code");
assert.equal(paragraph.children[2].textContent, "**mã**");
assert.equal(markdownBlock.firstElementChild, heading);
assert.equal(paragraph.firstElementChild, bold);
const rawMarkdown =
  "# Lộ trình\r\n\n**Học lại** và *đăng ký*; `**mã**` và **chưa đóng\\**";
assert.equal(markdownText.streamedText, rawMarkdown);
markdownText.complete(rawMarkdown);
assert.equal(
  paragraph.textContent,
  "Học lại và đăng ký; **mã** và **chưa đóng\\**",
);

const blankReplacement = setup();
blankReplacement.activity.showPreview("Bản nháp lỗi", false);
blankReplacement.activity.showPreview(" ", true);
blankReplacement.activity.beginVerification();
blankReplacement.activity.complete("Câu trả lời đã lưu.");
assert.equal(blankReplacement.container.children.length, 2);
assert.equal(
  blankReplacement.container.lastElementChild?.textContent,
  "Câu trả lời đã lưu.",
);

const nextMessage = new TestElement("div");
const nextActivity = confirmed.createActivity(
  nextMessage,
  "next-message",
  () => {},
);
nextActivity.complete("Câu trả lời mới.");
assert.notEqual(
  nextMessage.firstElementChild.id,
  confirmed.container.firstElementChild.id,
);
assert.equal(confirmed.activity.streamedText, "Thông tin 🎓 đã đối chiếu?");
assert.equal(nextActivity.streamedText, "Câu trả lời mới.");

const citations = [
  {
    referenceCode: "K21",
    sourceId: 12,
    chunkId: 21,
    sourceTitle: "Quy chế <học vụ>",
    pageNumber: 4,
    snippet: "Đoạn trích từ tài liệu.",
    sourceAvailable: true,
  },
];

function sourceTurn() {
  const unit = setup();
  unit.activity.complete("Nội dung trả lời giữ nguyên.");
  const footer = new TestElement("div");
  let settled = 0;
  const sources = unit.createSources(footer, () => settled++);
  return {
    unit,
    footer,
    sources,
    get settled() {
      return settled;
    },
  };
}

for (const arrivalMs of [1000, 3000, 5000]) {
  const { unit, footer, sources } = sourceTurn();
  const answer = unit.container.lastElementChild;
  sources.beginVerification();
  assert.equal(footer.textContent, "Đang tổng hợp các nguồn thông tin...");
  unit.advanceTo(arrivalMs);
  sources.receive(citations);
  if (arrivalMs < 3000) {
    unit.advanceTo(2999);
    assert.equal(footer.textContent, "Đang tổng hợp các nguồn thông tin...");
    assert.equal(footer.innerHTML, "");
    unit.advanceTo(3000);
  }
  assert.match(footer.innerHTML, /Quy chế &lt;học vụ&gt; · Trang 4/);
  assert.doesNotMatch(footer.innerHTML, /Nội dung trả lời/);
  assert.equal(unit.container.lastElementChild, answer);
  assert.equal(unit.timerCount, 0);
}

// Buffer nguồn đến trước agent.verifying và lấy mốc từ lúc dòng loading được hiển thị.
const early = sourceTurn();
early.sources.receive(citations);
early.unit.advanceTo(5000);
assert.equal(early.footer.innerHTML, "");
assert.equal(early.footer.textContent, "");
early.sources.beginVerification();
early.unit.advanceTo(7999);
assert.equal(early.footer.innerHTML, "");
assert.equal(early.settled, 0);
early.unit.advanceTo(8000);
const shownSources = early.footer.innerHTML;
assert.match(shownSources, /Đoạn trích từ tài liệu/);
early.sources.complete(citations);
assert.equal(early.footer.innerHTML, shownSources);
assert.equal(early.settled, 1);

const cancelled = sourceTurn();
cancelled.sources.beginVerification();
cancelled.sources.receive(citations);
cancelled.unit.advanceTo(1000);
cancelled.sources.cancel();
cancelled.unit.advanceTo(4000);
assert.equal(cancelled.footer.innerHTML, "");
assert.equal(cancelled.footer.textContent, "");
assert.equal(cancelled.unit.timerCount, 0);
assert.equal(cancelled.settled, 1);

// Nếu BE đã lưu trước thao tác dừng, vẫn hiển thị nguồn theo mốc loading ban đầu.
const savedBeforeCancel = sourceTurn();
savedBeforeCancel.sources.beginVerification();
savedBeforeCancel.sources.receive(citations);
savedBeforeCancel.unit.advanceTo(1000);
savedBeforeCancel.sources.stopLoading();
assert.equal(savedBeforeCancel.unit.timerCount, 0);
assert.equal(
  savedBeforeCancel.footer.textContent,
  "Đang tổng hợp các nguồn thông tin",
);
savedBeforeCancel.unit.advanceTo(2000);
savedBeforeCancel.sources.complete(citations);
savedBeforeCancel.unit.advanceTo(2999);
assert.equal(savedBeforeCancel.footer.innerHTML, "");
savedBeforeCancel.unit.advanceTo(3000);
assert.match(savedBeforeCancel.footer.innerHTML, /Quy chế/);

const empty = sourceTurn();
empty.sources.complete([]);
empty.unit.advanceTo(3000);
assert.equal(empty.footer.textContent, "");
assert.equal(empty.footer.innerHTML, "");
assert.equal(empty.settled, 1);

const invalid = sourceTurn();
invalid.sources.beginVerification();
invalid.sources.receive([
  { sourceTitle: "Dữ liệu sai schema", sourceAvailable: "true" },
]);
invalid.sources.complete(null);
invalid.unit.advanceTo(3000);
assert.equal(
  invalid.footer.textContent,
  "Không thể hiển thị nguồn tham chiếu.",
);
assert.equal(invalid.unit.timerCount, 0);

const extras = new TestElement("div");
ordered.finish(
  {
    querySelector: (selector: string) =>
      selector === ".extras" ? extras : null,
  } as unknown as HTMLElement,
  {
    content: "Nội dung đã lưu ở backend.",
    citations,
  },
  { streamedText: activity.streamedText },
);
assert.equal(ordered.container.children[1], intro);
assert.doesNotMatch(extras.innerHTML, /Quy chế/);
assert.match(extras.innerHTML, /data-copy="Mình sẽ kiểm tra 📚!/);

console.log(
  "PASS: Advisor interleaved streaming, tool lifecycle, Markdown and source timing",
);
