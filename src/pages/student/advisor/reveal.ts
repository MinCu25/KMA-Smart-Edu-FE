export const ADVISOR_REVEAL_DURATION_MS = 260;

/** Reveal semantic blocks in reading order without replaying existing chat content. */
export function revealAdvisorResults(
  roots: HTMLElement[],
  onUpdate: () => void,
  onComplete: () => void,
) {
  const blocks = roots.flatMap((root) => [
    root,
    ...root.querySelectorAll<HTMLElement>("[data-advisor-reveal]"),
  ]);
  for (const block of blocks) block.hidden = true;
  let index = 0;
  let timer: ReturnType<typeof setTimeout>;
  // Large payloads reveal in small batches, so a long study plan never takes ages.
  const batchSize = Math.max(1, Math.ceil(blocks.length / 18));

  function next() {
    const batch = blocks.slice(index, index + batchSize);
    for (const block of batch) {
      block.classList.add("advisor-reveal-item");
      block.hidden = false;
    }
    index += batch.length;
    onUpdate();
    if (index < blocks.length) timer = setTimeout(next, 100);
    else timer = setTimeout(onComplete, blocks.length ? ADVISOR_REVEAL_DURATION_MS : 0);
  }
  next();
  return () => clearTimeout(timer);
}
