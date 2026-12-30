/**
 * The checkbox clicks that the server hasn't answered yet, sent one at a time in the order they were made. It belongs to the page, not to an article, so it outlives a tab switch.
 */

/** A click on a task checkbox. */
export interface Click {
  /** The file's browse path. */
  reqPath: string;
  /** The box's index in the file. */
  index: number;
  /** What the click made of it. */
  checked: boolean;
}

/** See {@link createClickQueue}. */
export interface ClickQueue {
  /** What the newest unanswered click made of a box, if one did. */
  newest: (reqPath: string, index: number) => boolean | undefined;
  /** Whether a click on this file has no answer yet. */
  isWaiting: (reqPath: string) => boolean;
  /** Send a click once those before it are answered; it stops waiting with its answer. */
  send: <T>(click: Click, request: () => Promise<T>) => Promise<T>;
}

/** Start an empty queue. */
export function createClickQueue(): ClickQueue {
  /** Oldest first. */
  const waiting: Click[] = [];
  let last: Promise<unknown> = Promise.resolve();
  return {
    newest: (reqPath, index) =>
      waiting.filter((c) => c.reqPath === reqPath && c.index === index).at(-1)
        ?.checked,
    isWaiting: (reqPath) => waiting.some((c) => c.reqPath === reqPath),
    send: (click, request) => {
      waiting.push(click);
      const answer = last.then(request).finally(() => {
        waiting.shift();
      });
      last = answer.catch(() => undefined);
      return answer;
    },
  };
}
