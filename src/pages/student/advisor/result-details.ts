import { $, esc, modal } from "./dom";
import { renderAdvisorText } from "./response";

export function advisorResultLink(label: string, body: string, title = label) {
  if (!body) return "";
  return `<button type="button" class="advisor-result-link" data-advisor-result-detail="${esc(title)}"
    aria-haspopup="dialog" aria-controls="modal">${esc(label)}</button><template>${body}</template>`;
}

export function openAdvisorResultDetail(trigger: HTMLElement) {
  const template = trigger.nextElementSibling;
  if (!(template instanceof HTMLTemplateElement)) return;
  const content = template.content.cloneNode(true) as DocumentFragment;
  for (const prose of content.querySelectorAll<HTMLElement>("[data-advisor-result-prose]")) {
    renderAdvisorText(prose, prose.textContent);
  }
  modal(trigger.dataset.advisorResultDetail ?? "", content);
  $("#modal").classList.add("advisor-result-dialog");
  $("#modalBody").scrollTop = 0;
}
