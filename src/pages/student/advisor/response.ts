import { requireElement } from "./dom";

export function renderAdvisorText(
  container: HTMLElement,
  text: string | null | undefined,
) {
  function appendInline(node: HTMLElement, value: string) {
    let offset = 0;
    for (const match of value.matchAll(
      /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g,
    )) {
      node.append(document.createTextNode(value.slice(offset, match.index)));
      const token = match[0];
      const bold = token.startsWith("**");
      const element = document.createElement(
        token.startsWith("`") ? "code" : bold ? "strong" : "em",
      );
      element.textContent = token.slice(bold ? 2 : 1, bold ? -2 : -1);
      node.append(element);
      offset = match.index + token.length;
    }
    node.append(document.createTextNode(value.slice(offset)));
  }

  const fragment = document.createDocumentFragment();
  let paragraph: HTMLParagraphElement | undefined;
  let list: HTMLOListElement | HTMLUListElement | undefined;
  for (const sourceLine of (text ?? "").split(/\r?\n/)) {
    const line = sourceLine.trim();
    const heading = /^#{1,6}\s+(.+)$/.exec(line);
    const item = /^(?:([-+*])|(\d+)[.)])\s+(.+)$/.exec(line);
    if (item) {
      paragraph = undefined;
      const kind = item[2] ? "ol" : "ul";
      if (list?.localName !== kind) {
        list = document.createElement(kind);
        if (list instanceof HTMLOListElement) list.start = Number(item[2]);
        fragment.append(list);
      }
      const member = document.createElement("li");
      appendInline(member, item[3]);
      list.append(member);
    } else {
      list = undefined;
      if (!line) {
        paragraph = undefined;
      } else if (heading) {
        paragraph = undefined;
        const title = document.createElement("h3");
        appendInline(title, heading[1]);
        fragment.append(title);
      } else {
        if (!paragraph) {
          paragraph = document.createElement("p");
          fragment.append(paragraph);
        } else {
          paragraph.append(document.createElement("br"));
        }
        appendInline(paragraph, line);
      }
    }
  }
  container.classList.add("live-advisor-prose");
  container.replaceChildren(fragment);
}

export function createAdvisorTextStream(
  container: HTMLElement,
  onUpdate: () => void,
) {
  const text = document.createTextNode("");
  const cursor = document.createElement("span");
  cursor.className = "cursor";
  let characters: string[] = [];
  let position = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let completion: (() => void) | undefined;
  let mounted = false;
  let cancelled = false;

  function schedule() {
    if (!cancelled && timer === undefined) timer = setTimeout(tick, 16);
  }

  function mount() {
    if (!mounted) {
      container.replaceChildren(text, cursor);
      mounted = true;
    }
  }

  function reveal(count: number) {
    if (!count && !completion) return;
    mount();
    const end = Math.min(position + count, characters.length);
    text.appendData(characters.slice(position, end).join(""));
    position = end;
    onUpdate();
    if (position === characters.length && completion) {
      const done = completion;
      completion = undefined;
      cursor.remove();
      done();
    }
  }

  function tick() {
    timer = undefined;
    if (cancelled) return;
    reveal(4);
    if (position < characters.length) schedule();
  }

  return {
    get hasContent() {
      return characters.length > 0;
    },
    showPreview(delta: string, replace: boolean) {
      if (cancelled) return;
      mount();
      if (replace) text.data = delta;
      else text.appendData(delta);
      characters = Array.from(text.data);
      position = characters.length;
      onUpdate();
    },
    append(delta: unknown) {
      if (cancelled || typeof delta !== "string" || !delta) return;
      for (const character of delta) characters.push(character);
      schedule();
    },
    complete(content: string | null | undefined, done: () => void) {
      if (cancelled) return;
      // The final response is authoritative, but queued text must still appear gradually.
      characters = Array.from(content ?? "");
      if (!(content ?? "").startsWith(text.data)) {
        text.data = "";
        position = 0;
      }
      completion = done;
      schedule();
    },
    flush() {
      if (cancelled) return;
      clearTimeout(timer);
      timer = undefined;
      reveal(characters.length - position);
      cursor.remove();
    },
    cancel() {
      cancelled = true;
      clearTimeout(timer);
      completion = undefined;
      cursor.remove();
    },
  };
}

export type AdvisorProgressStep = {
  label: string;
  running?: boolean;
  note?: string;
};

export function renderAdvisorProgress(
  container: HTMLElement,
  steps: AdvisorProgressStep[],
  {
    pendingLabel,
    elapsedMs,
  }: { pendingLabel?: string; elapsedMs?: number } = {},
) {
  if (!steps.length) {
    container.replaceChildren();
    if (pendingLabel) {
      const status = document.createElement("div");
      status.className = "advisor-progress-wait";
      status.setAttribute("role", "status");
      status.innerHTML = '<i class="spinner" aria-hidden="true"></i>';
      status.append(pendingLabel);
      container.append(status);
    }
    return;
  }

  let details =
    container.querySelector<HTMLDetailsElement>(".advisor-progress");
  if (!details) {
    details = document.createElement("details");
    details.className = "advisor-progress";
    details.innerHTML = `
      <summary><span class="advisor-progress-label" aria-live="polite"></span></summary>
      <div class="advisor-progress-panel">
        <p class="advisor-progress-time" hidden></p>
        <ul class="advisor-progress-steps" role="list"></ul>
      </div>`;
    container.replaceChildren(details);
  }

  const runningStep = [...steps].reverse().find(({ running }) => running);
  requireElement(details, ".advisor-progress-label").textContent =
    runningStep?.label || pendingLabel || "Tiến trình xử lý";

  const time = requireElement(details, ".advisor-progress-time");
  time.hidden = !Number.isFinite(elapsedMs);
  if (typeof elapsedMs === "number" && !time.hidden) {
    const seconds = Math.floor(elapsedMs / 1000);
    time.textContent = `Thời gian xử lý · ${seconds ? `${seconds} giây` : "dưới 1 giây"}`;
  }

  requireElement(details, ".advisor-progress-steps").replaceChildren(
    ...steps.map(({ label, running, note }) => {
      const item = document.createElement("li");
      item.textContent = label;
      item.toggleAttribute("data-running", Boolean(running));
      if (note) {
        const status = document.createElement("span");
        status.className = "advisor-progress-note";
        status.textContent = note;
        item.append(status);
      }
      return item;
    }),
  );
}
