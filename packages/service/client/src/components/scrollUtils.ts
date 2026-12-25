/**
 * Smooth scroll utilities for in-page navigation.
 */
const SCROLL_DURATION = 600;

/** Space left above the element scrolled to (px). */
const TOP_MARGIN = 16;

/**
 * Scrolls a container smoothly until the element with this id is at its top, and puts the id in the address.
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
  if (!container || !document.getElementById(id)) return;
  const startY = container.scrollTop;
  const startTime = performance.now();

  const step = (currentTime: number) => {
    const el = document.getElementById(id);
    if (!el) return;
    const targetY =
      container.scrollTop +
      el.getBoundingClientRect().top -
      container.getBoundingClientRect().top -
      TOP_MARGIN;
    const progress = Math.min((currentTime - startTime) / SCROLL_DURATION, 1);
    const ease =
      progress < 0.5
        ? 4 * progress * progress * progress
        : 1 - Math.pow(-2 * progress + 2, 3) / 2;
    container.scrollTop = startY + (targetY - startY) * ease;
    if (progress < 1) requestAnimationFrame(step);
  };

  requestAnimationFrame(step);
  window.history.replaceState(null, '', `#${id}`);
}
