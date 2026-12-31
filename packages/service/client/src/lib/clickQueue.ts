/**
 * The checkbox clicks that the server hasn't answered yet, sent one at a time for each file, in the order they were made. It belongs to the page, not to an article, so it outlives a tab switch.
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
  /** Send a click once those before it on its file are answered; it stops waiting with its answer. */
  send: <T>(click: Click, request: () => Promise<T>) => Promise<T>;
}

/** Start an empty queue. */
export function createClickQueue(): ClickQueue {
  /** Oldest first. */
  const waiting: Click[] = [];
  /** The last answer to come, by file: one that hangs holds back no other file. */
  const last = new Map<string, Promise<unknown>>();
  return {
    newest: (reqPath, index) =>
      waiting.filter((c) => c.reqPath === reqPath && c.index === index).at(-1)
        ?.checked,
    isWaiting: (reqPath) => waiting.some((c) => c.reqPath === reqPath),
    send: (click, request) => {
      waiting.push(click);
      const before = last.get(click.reqPath) ?? Promise.resolve();
      const answer = before.then(request).finally(() => {
        waiting.splice(waiting.indexOf(click), 1);
      });
      last.set(
        click.reqPath,
        answer.catch(() => undefined),
      );
      return answer;
    },
  };
}
