import assert from "node:assert/strict";
import { build } from "esbuild";
import { runInNewContext } from "node:vm";

const { outputFiles: [compiled] } = await build({
  entryPoints: ["src/pages/student/advisor/response.ts"],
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
  const createStream = runInNewContext(`${compiled.text}\nmodule.exports.createAdvisorTextStream`, {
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
  const stream = createStream(container, () => {});
  return {
    stream, container, timers,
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
