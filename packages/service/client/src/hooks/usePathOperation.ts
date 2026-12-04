/**
 * One file or folder operation in the web UI (Decision 44): `review` asks the server for the `dryRun` preview (every check runs, nothing changes), `confirm` runs exactly the target that was reviewed with `userConfirmed: true` after the user agreed (an answer to an older request is dropped), and a 409 offers the first free name the server reports missing (`linkInfo`), except for a rename to the entry's own name, which changes nothing. Calls the API.
 */
import type { PathOperationPreview } from '@karmaniverous/jeeves-server-core';
import { isServerError } from '@karmaniverous/jeeves-server-sdk';
import { useCallback, useRef, useState } from 'react';

import { firstFreeName } from '@/lib/freeName';
import { nameOf, parentOf, type PathOperation } from '@/lib/pathOperations';
import { server } from '@/lib/server';
import { errorMessage } from '@/lib/serverErrors';

/** Where a copy, move or rename puts the entry. */
export interface OperationTarget {
  /** Destination folder's browse path (copy, move; no leading slash). */
  folder: string;
  /** The entry's name there. */
  name: string;
}

/**
 * Call the operation's route.
 *
 * @param operation - The operation.
 * @param source - The entry's browse path (no leading slash).
 * @param target - Where it goes (not for a delete).
 * @param flags - `dryRun` or `userConfirmed`.
 * @returns The route's answer.
 */
function callOperation(
  operation: PathOperation,
  source: string,
  target: OperationTarget,
  flags: { dryRun: true } | { userConfirmed: true },
) {
  const base = { '*': source, ...flags };
  const to = { destination: `/${target.folder}`, name: target.name };
  switch (operation) {
    case 'delete':
      return server.pathDelete(base);
    case 'copy':
      return server.pathCopy({ ...base, ...to });
    case 'move':
      return server.pathMove({ ...base, ...to });
    case 'rename':
      return server.pathRename({ ...base, name: target.name });
  }
}

/** The state of one operation dialog. */
export interface PathOperationState {
  preview: PathOperationPreview | null;
  /** The target `preview` was made for: the one a confirm sends. */
  reviewed: OperationTarget | null;
  busy: boolean;
  error: string | null;
  /** A free name to offer after a 409. */
  suggestion: string | null;
}

const IDLE: PathOperationState = {
  preview: null,
  reviewed: null,
  busy: false,
  error: null,
  suggestion: null,
};

/**
 * Review and run one operation on `source`.
 *
 * @param operation - The operation.
 * @param source - The entry's browse path (no leading slash).
 * @returns The state, `review`, `confirm` (runs the reviewed target;
 *   resolves to it when done, else null) and `reset` (inputs changed: drop
 *   the preview and any review still under way).
 */
export function usePathOperation(operation: PathOperation, source: string) {
  const [state, setState] = useState<PathOperationState>(IDLE);
  /** The latest request's number: an older answer is dropped. */
  const seqRef = useRef(0);

  const fail = useCallback(
    async (error: unknown, target: OperationTarget) => {
      // A rename to the entry's own name changes nothing: the server says
      // so, and a copy-style name would be no answer (#351 finding 26).
      const unchanged =
        operation === 'rename' && target.name === nameOf(source);
      const conflict =
        isServerError(error) && error.status === 409 && !unchanged;
      const folder = operation === 'rename' ? parentOf(source) : target.folder;
      const seq = seqRef.current;
      const suggestion = conflict
        ? await firstFreeName(folder, target.name)
        : null;
      if (seq !== seqRef.current) return;
      setState({
        ...IDLE,
        error: errorMessage(error, `${operation} failed.`),
        suggestion,
      });
    },
    [operation, source],
  );

  const review = useCallback(
    async (target: OperationTarget) => {
      const seq = ++seqRef.current;
      setState({ ...IDLE, busy: true });
      try {
        const preview = await callOperation(operation, source, target, {
          dryRun: true,
        });
        if (seq !== seqRef.current) return;
        if ('dryRun' in preview)
          setState({ ...IDLE, preview, reviewed: target });
      } catch (error) {
        if (seq === seqRef.current) await fail(error, target);
      }
    },
    [fail, operation, source],
  );

  const { reviewed } = state;
  const confirm = useCallback(async (): Promise<OperationTarget | null> => {
    if (!reviewed) return null;
    // A review still under way is dropped; this call's own failure is not.
    seqRef.current++;
    setState((s) => ({ ...s, busy: true, error: null }));
    try {
      await callOperation(operation, source, reviewed, {
        userConfirmed: true,
      });
      setState(IDLE);
      return reviewed;
    } catch (error) {
      await fail(error, reviewed);
      return null;
    }
  }, [fail, operation, reviewed, source]);

  const reset = useCallback(() => {
    seqRef.current++;
    setState(IDLE);
  }, []);

  return { ...state, review, confirm, reset };
}
