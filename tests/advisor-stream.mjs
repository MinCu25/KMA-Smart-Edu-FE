import assert from "node:assert/strict";
import { build } from "esbuild";
import { runInNewContext } from "node:vm";

const { outputFiles: [compiled] } = await build({
  stdin: {
    contents: `
      export { createAdvisorTextStream } from "./src/pages/student/advisor/response.ts";
      export { finish } from "./src/pages/student/advisor/live-cards.ts";
    `,
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  platform: "node",
  format: "cjs",
});

function setup() {
  const timers = new Map();
  let nextTimer = 0;
  let cursor;
  const container = {
    children: [],
    replaceChildren(...children) { this.children = children; },
    get textContent() { return this.children.map((child) => child.data ?? "").join(""); },
  };
  const { createAdvisorTextStream, finish } = runInNewContext(`${compiled.text}\nmodule.exports`, {
    module: { exports: {} },
    document: {
      createTextNode: (data) => ({ data, appendData(value) { this.data += value; } }),
      createElement: () => (cursor = { removed: false, remove() { this.removed = true; } }),
    },
    setTimeout(callback) {
      timers.set(++nextTimer, callback);
      return nextTimer;
    },
    clearTimeout: (id) => timers.delete(id),
  });
  const stream = createAdvisorTextStream(container, () => {});
  return {
    stream, container, timers, finish,
    get cursorRemoved() { return cursor.removed; },
    tick() {
      assert.equal(timers.size, 1, "Only one reveal timer should be active");
      const [id, callback] = timers.entries().next().value;
      timers.delete(id);
      callback();
    },
    drain() {
      for (let remaining = 100; timers.size; remaining--) {
        assert(remaining > 0, "The reveal queue should finish");
        this.tick();
      }
    },
  };
}

// Coalesced deltas and the terminal event can arrive before the browser paints.
const burst = setup();
const answer = "Chào bạn 🎓! Đây là câu trả lời về học vụ.";
let completed = 0;
burst.stream.append("Chào bạn 🎓! ");
burst.stream.append("Đây là câu trả lời ");
burst.stream.complete(answer, () => completed++);
assert.equal(burst.container.textContent, "");
assert.equal(completed, 0);
burst.tick();
assert(burst.container.textContent.length > 0);
assert(burst.container.textContent.length < answer.length);
assert(answer.startsWith(burst.container.textContent));
assert.equal(completed, 0);
burst.drain();
assert.equal(burst.container.textContent, answer);
assert.equal(completed, 1);
assert(burst.cursorRemoved);

// A completed response without deltas still types out and preserves Unicode.
const finalOnly = setup();
const unicodeAnswer = "🎓🎉🇻🇳 Học tập tốt!";
finalOnly.stream.complete(unicodeAnswer, () => {});
finalOnly.tick();
assert(finalOnly.container.textContent.isWellFormed());
assert(unicodeAnswer.startsWith(finalOnly.container.textContent));
assert.notEqual(finalOnly.container.textContent, unicodeAnswer);
assert.equal(finalOnly.timers.size, 1);
finalOnly.drain();
assert.equal(finalOnly.container.textContent, unicodeAnswer);

// Later chunks resume the same text, and final content never duplicates it.
const resumed = setup();
resumed.stream.append("Chào bạn");
resumed.drain();
assert.equal(resumed.container.textContent, "Chào bạn");
assert(resumed.stream.hasContent);
resumed.stream.append(" sinh viên");
resumed.tick();
resumed.stream.complete("Chào bạn sinh viên!", () => {});
resumed.drain();
assert.equal(resumed.container.textContent, "Chào bạn sinh viên!");

// Reconciliation uses the final response if generated text was revised.
const corrected = setup();
corrected.stream.append("Nội dung ban đầu");
corrected.tick();
corrected.stream.complete("Kết quả chính thức", () => {});
corrected.drain();
assert.equal(corrected.container.textContent, "Kết quả chính thức");

// Bản nháp xuất hiện ngay và được thay tại chỗ khi backend chốt lượt.
const live = setup();
live.stream.showPreview("Theo quy chế ", false);
live.stream.showPreview("[K21].", false);
assert.equal(live.container.textContent, "Theo quy chế [K21].");
assert.equal(live.timers.size, 0);
live.stream.showPreview("", true);
assert.equal(live.container.textContent, "");
live.stream.showPreview("Câu trả lời mới.", false);
let liveCompleted = false;
live.stream.complete("Kết quả đã xác minh.", () => { liveCompleted = true; });
live.stream.flush();
assert.equal(live.container.textContent, "Kết quả đã xác minh.");
assert(liveCompleted);

// Khi lượt chốt, thẻ nguồn được thêm phía dưới mà vẫn giữ nguyên nút text đã stream.
const preserved = setup();
preserved.stream.showPreview("Theo quy chế [K21].", false);
const streamedTextNode = preserved.container.children[0];
const extras = {
  innerHTML: "",
  insertAdjacentHTML(_position, html) { this.innerHTML += html; },
};
preserved.finish({
  querySelector(selector) {
    if (selector === ".prose") return preserved.container;
    if (selector === ".extras") return extras;
    return null;
  },
}, {
  content: "Nội dung đã lưu ở backend.",
  citations: [{ referenceCode: "K21", sourceTitle: "Quy chế học vụ", sourceAvailable: true }],
}, { preserveStreamedText: true });
assert.equal(preserved.container.children[0], streamedTextNode);
assert.equal(preserved.container.textContent, "Theo quy chế [K21].");
assert.match(extras.innerHTML, /Quy chế học vụ/);
assert.match(extras.innerHTML, /data-copy="Theo quy chế \[K21\]\."/);

// Ending a failed/deleted turn cancels queued work and its completion callback.
const cancelled = setup();
cancelled.stream.complete(answer, () => assert.fail("Cancelled turn completed"));
cancelled.tick();
const partial = cancelled.container.textContent;
cancelled.stream.cancel();
cancelled.stream.append("Không được hiển thị");
assert.equal(cancelled.timers.size, 0);
assert.equal(cancelled.container.textContent, partial);
assert(cancelled.cursorRemoved);

// Stopping after the server completed can finish locally without a cancel request.
const flushed = setup();
let flushedCount = 0;
flushed.stream.complete(answer, () => flushedCount++);
flushed.stream.flush();
assert.equal(flushed.container.textContent, answer);
assert.equal(flushedCount, 1);
assert.equal(flushed.timers.size, 0);
assert(flushed.cursorRemoved);

const empty = setup();
let emptyCount = 0;
empty.stream.complete("", () => emptyCount++);
empty.drain();
assert.equal(emptyCount, 1);
assert.equal(empty.container.textContent, "");

console.log("PASS: progressive Advisor text, burst/final reconciliation, Unicode, cancellation and completion");
