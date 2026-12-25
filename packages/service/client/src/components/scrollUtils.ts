/**
 * Smooth scroll utilities for in-page navigation.
 */
const SCROLL_DURATION = 600;

/** Scroll to a target, looked up at every step: what is above it can change height as it comes into view (a code block is measured only then). */
function smoothScrollTo(
  container: HTMLElement | Window,
  targetOf: () => number,
) {
  const isWindow = container === window;
  const startY = isWindow
    ? window.scrollY
    : (container as HTMLElement).scrollTop;
  if (Math.abs(targetOf() - startY) < 2) return;
  const startTime = performance.now();

  function step(currentTime: number) {
    const elapsed = currentTime - startTime;
    const progress = Math.min(elapsed / SCROLL_DURATION, 1);
    const ease =
      progress < 0.5
        ? 4 * progress * progress * progress
        : 1 - Math.pow(-2 * progress + 2, 3) / 2;
    const diff = targetOf() - startY;
    if (isWindow) {
      window.scrollTo(0, startY + diff * ease);
    } else {
      (container as HTMLElement).scrollTop = startY + diff * ease;
    }
    if (progress < 1) requestAnimationFrame(step);
  }

  requestAnimationFrame(step);
}

export function scrollToIdInContainer(
  container: HTMLElement | null,
  id: string,
) {
  const el = document.getElementById(id);
  if (el && container) {
    smoothScrollTo(
      container,
      () =>
        container.scrollTop +
        el.getBoundingClientRect().top -
        container.getBoundingClientRect().top -
        16,
    );
    window.history.replaceState(null, '', `#${id}`);
  }
}
