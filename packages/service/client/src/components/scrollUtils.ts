/**
 * Smooth scroll utilities for in-page navigation.
 */
const SCROLL_DURATION = 600;

/** Space left above the element scrolled to (px). */
const TOP_MARGIN = 16;

/** Where to scroll a container for the element with this id to be at its top; null when there is no such element. */
function targetOf(container: HTMLElement, id: string): number | null {
  const el = document.getElementById(id);
  return (
    el &&
    container.scrollTop +
      el.getBoundingClientRect().top -
      container.getBoundingClientRect().top -
      TOP_MARGIN
  );
}

/**
 * Scrolls a container smoothly until the element with this id is at its top, and puts the id in the address. Does not scroll when it is already there, so the reader's own scrolling isn't undone.
 *
 * The element is looked up and measured at every step. What is above it can change height as it comes into view (a code block is measured only then), and a document that renders again replaces it. If it is gone, the scroll ends where it is.
 *
 * @param container - The scrolling area.
 * @param id - The element's id.
 */
export function scrollToIdInContainer(
  container: HTMLElement | null,
  id: string,
) {
  if (!container) return;
  const first = targetOf(container, id);
  if (first === null) return;
  window.history.replaceState(null, '', `#${id}`);
  const startY = container.scrollTop;
  if (Math.abs(first - startY) < 2) return;
  const startTime = performance.now();

  const step = (currentTime: number) => {
    const targetY = targetOf(container, id);
    if (targetY === null) return;
    const progress = Math.min((currentTime - startTime) / SCROLL_DURATION, 1);
    const ease =
      progress < 0.5
        ? 4 * progress * progress * progress
        : 1 - Math.pow(-2 * progress + 2, 3) / 2;
    container.scrollTop = startY + (targetY - startY) * ease;
    if (progress < 1) requestAnimationFrame(step);
  };

  requestAnimationFrame(step);
}
