/**
 * The grant store (spec 3.19 §6.6, Decisions 131, 136): every grant of the instance, loaded from `grantDir` at startup and read from memory on every check; each change is written to the grant's own file under that file's lock (`withFileLock`) before memory changes. Allowing a client again replaces the insider's grant for that client and resource. Reads and writes the file system; decides nothing about tokens.
 *
 * @packageDocumentation
 */

import type { Grant } from '@karmaniverous/jeeves-server-core';

import { withFileLock, withFileLocks } from '../../util/lockManager.js';
import {
  deleteGrantFile,
  grantFilePath,
  readGrantFiles,
  writeGrantFile,
} from './grantFiles.js';

/** One grant, under its lock (`GrantStore.transact`). */
export interface GrantTransaction {
  /** The grant as it stands, or undefined when it is gone. */
  readonly grant: Grant | undefined;
  /** Write a new version of the grant (same id), then keep it. */
  save(grant: Grant): Promise<void>;
  /** Delete the grant (nothing when it is gone). */
  remove(): Promise<void>;
}

/** Which of a grant's refresh-token hashes a hash is. */
export type RefreshMatch = 'current' | 'previous';

/** The grants of one grant folder. */
export interface GrantStore {
  /** The grant folder. */
  readonly grantDir: string;
  /** A grant by id. */
  get(id: string): Grant | undefined;
  /** Every grant. */
  list(): Grant[];
  /** The grants of one insider (email, any case), oldest first. */
  listFor(insider: string): Grant[];
  /** The grant whose current or previous refresh-token hash this is. */
  findByRefreshHash(
    hash: string,
  ): { grant: Grant; match: RefreshMatch } | undefined;
  /**
   * Store a new grant, replacing the grant of the same insider, client and
   * resource (Decision 136).
   *
   * @returns The grant it replaced, if any.
   */
  create(grant: Grant): Promise<Grant | undefined>;
  /**
   * Work on one grant under its file's lock: `work` sees the grant as it
   * stands once the lock is held (undefined when it is gone), and may save
   * a new version of it or delete it.
   *
   * @returns What `work` returned.
   */
  transact<T>(
    id: string,
    work: (tx: GrantTransaction) => Promise<T>,
  ): Promise<T>;
  /**
   * Delete a grant.
   *
   * @returns The grant deleted, or undefined when there was none.
   */
  remove(id: string): Promise<Grant | undefined>;
}

/** What makes two grants one connection: insider, client and resource. */
const connectionOf = (grant: Grant): string =>
  JSON.stringify([grant.insider, grant.clientId, grant.resource]);

/**
 * Load a grant store from its folder.
 *
 * @param grantDir - The grant folder (created on the first write).
 * @param onSkip - Told of each file that isn't a grant.
 * @returns The store.
 */
export async function loadGrantStore(
  grantDir: string,
  onSkip: (file: string, reason: string) => void = () => undefined,
): Promise<GrantStore> {
  const grants = new Map<string, Grant>(
    (await readGrantFiles(grantDir, onSkip)).map((g) => [g.id, g]),
  );
  const fileOf = (id: string) => grantFilePath(grantDir, id);
  /** The last create, which the next one waits for. */
  let creating: Promise<unknown> = Promise.resolve();

  const transact = <T>(
    id: string,
    work: (tx: GrantTransaction) => Promise<T>,
  ): Promise<T> =>
    withFileLock(fileOf(id), () =>
      work({
        get grant() {
          return grants.get(id);
        },
        save: async (grant) => {
          if (grant.id !== id)
            throw new Error(`Grant ${id} can't become ${grant.id}`);
          await writeGrantFile(grantDir, grant);
          grants.set(id, grant);
        },
        remove: async () => {
          if (!grants.has(id)) return;
          await deleteGrantFile(grantDir, id);
          grants.delete(id);
        },
      }),
    );

  return {
    grantDir,
    get: (id) => grants.get(id),
    list: () => [...grants.values()],
    listFor: (insider) => {
      const email = insider.toLowerCase();
      return [...grants.values()]
        .filter((g) => g.insider === email)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    },
    findByRefreshHash: (hash) => {
      for (const grant of grants.values()) {
        if (grant.refresh.current === hash) return { grant, match: 'current' };
        if (grant.refresh.previous === hash)
          return { grant, match: 'previous' };
      }
      return undefined;
    },
    create: (grant) => {
      // Creates run one at a time, each finding the grant it replaces once
      // the one before has stored its own, so racing consents for one
      // connection leave one grant (Decision 136).
      const created = creating.then(() => {
        const connection = connectionOf(grant);
        const old = [...grants.values()].find(
          (g) => connectionOf(g) === connection,
        );
        const files = [fileOf(grant.id), ...(old ? [fileOf(old.id)] : [])];
        return withFileLocks(files, async () => {
          const replaced = old && grants.get(old.id);
          await writeGrantFile(grantDir, grant);
          grants.set(grant.id, grant);
          if (!replaced) return undefined;
          await deleteGrantFile(grantDir, replaced.id);
          grants.delete(replaced.id);
          return replaced;
        });
      });
      // The next create waits for this one, failed or not.
      creating = created.then(
        () => undefined,
        () => undefined,
      );
      return created;
    },
    transact,
    remove: (id) =>
      transact(id, async (tx) => {
        const grant = tx.grant;
        await tx.remove();
        return grant;
      }),
  };
}
