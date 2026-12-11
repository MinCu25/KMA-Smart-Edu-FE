import { esc, requireElement } from "./dom";

let nextId = 0;

export function advisorQuickView(
  label: string,
  title: string,
  content: string,
  showInfoIcon = false,
) {
  const id = `advisor-quick-view-${++nextId}`;
  return `<div class="advisor-quick-view">
    <button type="button" class="advisor-quick-view-trigger" popovertarget="${id}" aria-controls="${id}" aria-expanded="false">
      ${showInfoIcon ? '<span aria-hidden="true">ⓘ</span>' : ""}
      <span class="advisor-quick-view-label">${esc(label)}</span>
    </button>
    <div id="${id}" class="advisor-quick-view-panel" popover="auto" role="region" aria-label="${esc(title)}" tabindex="-1">
      <strong>${esc(title)}</strong>${content}
    </div>
  </div>`;
}

function placeQuickView(panel: HTMLElement, trigger: HTMLElement) {
  const viewport = document.documentElement;
  const anchor = trigger.getBoundingClientRect();
  const scrollport = trigger.closest(".messages")?.getBoundingClientRect();
  const topEdge = Math.max(0, scrollport?.top ?? 0);
  const bottomEdge = Math.min(viewport.clientHeight, scrollport?.bottom ?? viewport.clientHeight);
  if (anchor.bottom <= topEdge || anchor.top >= bottomEdge) {
    panel.hidePopover();
    return;
  }

  const margin = 10;
  const gap = 5;
  const below = viewport.clientHeight - anchor.bottom - gap - margin;
  const above = anchor.top - gap - margin;
  let opensAbove = false;
  if (!trigger.closest(".advisor-source-list")) {
    panel.style.removeProperty("--advisor-quick-view-space");
    const panelHeight = panel.offsetHeight;
    opensAbove = above >= panelHeight || (below < panelHeight && above > below);
  }
  panel.style.setProperty(
    "--advisor-quick-view-space",
    `${Math.max(0, opensAbove ? above : below)}px`,
  );
  panel.style.left = `${Math.max(margin, Math.min(anchor.left, viewport.clientWidth - panel.offsetWidth - margin))}px`;
  panel.style.top = `${opensAbove ? anchor.top - panel.offsetHeight - gap : anchor.bottom + gap}px`;
}

function repositionOpenQuickView(event: Event) {
  const panel = document.querySelector<HTMLElement>(".advisor-quick-view-panel:popover-open");
  const trigger = panel?.previousElementSibling;
  if (panel && trigger instanceof HTMLElement && event.target !== panel) {
    placeQuickView(panel, trigger);
  }
}

export function enableAdvisorQuickViews(root: HTMLElement) {
  for (const entry of root.querySelectorAll<HTMLElement>(".advisor-quick-view")) {
    const trigger = requireElement<HTMLButtonElement>(entry, ".advisor-quick-view-trigger");
    const panel = requireElement(entry, ".advisor-quick-view-panel");

    if (typeof panel.showPopover !== "function") {
      const details = document.createElement("details");
      const summary = document.createElement("summary");
      summary.className = trigger.className;
      summary.append(...trigger.childNodes);
      details.append(summary, ...panel.childNodes);
      entry.replaceChildren(details);
      continue;
    }

    // Shared listeners use the open top-layer panel, even when the chat scrolls.
    window.addEventListener("resize", repositionOpenQuickView);
    document.addEventListener("scroll", repositionOpenQuickView, { capture: true, passive: true });

    let closeTimer: ReturnType<typeof setTimeout> | undefined;
    const keepOpen = () => clearTimeout(closeTimer);
    const isOpen = () => panel.matches(":popover-open");

    function show() {
      keepOpen();
      if (!isOpen()) panel.showPopover();
      placeQuickView(panel, trigger);
    }

    function closeIfHovering() {
      keepOpen();
      if (isOpen() && !panel.hasAttribute("data-pinned")) {
        // Allow the pointer to cross the gap between the chip and the panel.
        closeTimer = setTimeout(() => {
          if (panel.isConnected && isOpen()) panel.hidePopover();
        }, 180);
      }
    }

    panel.addEventListener("beforetoggle", (event) => {
      const open = (event as ToggleEvent).newState === "open";
      trigger.setAttribute("aria-expanded", String(open));
      if (!open) {
        keepOpen();
        panel.removeAttribute("data-pinned");
      }
    });
    trigger.addEventListener("pointerenter", (event) => {
      if (event.pointerType !== "mouse") return;
      if (isOpen()) keepOpen();
      else if (!document.querySelector(".advisor-quick-view-panel[data-pinned]:popover-open")) show();
    });
    trigger.addEventListener("pointerleave", closeIfHovering);
    panel.addEventListener("pointerenter", keepOpen);
    panel.addEventListener("pointerleave", closeIfHovering);
    trigger.addEventListener("click", (event) => {
      event.preventDefault();
      if (isOpen() && panel.hasAttribute("data-pinned")) {
        panel.hidePopover();
        return;
      }
      show();
      if (isOpen()) {
        panel.setAttribute("data-pinned", "");
        if (event.detail === 0) panel.focus({ preventScroll: true });
      }
    });
  }
}
