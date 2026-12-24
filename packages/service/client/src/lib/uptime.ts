/**
 * An uptime in words, for the Connect page's **The instance** section: minutes under an hour, hours under two days, then days. Pure.
 */

/**
 * A duration in words.
 *
 * @param seconds - The duration.
 * @returns Days, hours or minutes.
 */
export const uptimeText = (seconds: number): string => {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${String(minutes)} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${String(hours)} h`;
  return `${String(Math.floor(hours / 24))} days`;
};
