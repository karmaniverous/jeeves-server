/**
 * The builds of one kind an instance serves, over their cache folder (`buildStore.ts`): the current one, and the one before it for a day after it was replaced. A new instance of it (a restart) picks up what the last one served. Reads and writes that folder.
 *
 * @packageDocumentation
 */

import fs from 'node:fs';

import type { BuildBase, BuildKind } from './buildKinds.js';
import {
  buildFilePath,
  previousServed,
  pruneBuilds,
  readBuild,
  readState,
  saveState,
  type StoreState,
  writeBuild,
} from './buildStore.js';

/** The builds served from one cache folder. */
export class ServedBuilds<B extends BuildBase> {
  readonly #dir: string;
  readonly #kind: BuildKind<B>;
  readonly #now: () => number;
  #state: StoreState;
  #current: B | undefined;
  #previous: B | undefined;

  /**
   * Opens the cache: what it served last is served again.
   *
   * @param dir - The cache folder (it may not exist yet).
   * @param kind - The kind of build it holds.
   * @param now - The clock (ms).
   */
  constructor(dir: string, kind: BuildKind<B>, now: () => number) {
    this.#dir = dir;
    this.#kind = kind;
    this.#now = now;
    this.#state = readState(dir);
    const read = (digest: string | undefined) =>
      digest === undefined ? undefined : readBuild(dir, digest, kind);
    this.#current = read(this.#state.current);
    this.#previous = read(this.#state.previous);
    if (!this.#current) this.#state = {};
  }

  /** The current build, if any. */
  get current(): B | undefined {
    return this.#current;
  }

  /**
   * Write a build and serve it in place of the current one, which stays
   * served for a day.
   *
   * @param build - Its record.
   * @param files - Its files, by name.
   */
  publish(build: B, files: Record<string, Uint8Array | string>): void {
    writeBuild(this.#dir, build, files, this.#kind);
    const state: StoreState = this.#current
      ? {
          current: build.digest,
          previous: this.#current.digest,
          replacedAt: new Date(this.#now()).toISOString(),
        }
      : { current: build.digest };
    saveState(this.#dir, state);
    this.#state = state;
    this.#previous = this.#current;
    this.#current = build;
  }

  /** Delete every build that is no longer served. */
  prune(): void {
    this.#state = pruneBuilds(this.#dir, this.#state, this.#now());
    if (!this.#state.previous) this.#previous = undefined;
  }

  /** Serve nothing; the files stay for a later start. */
  withdraw(): void {
    this.#current = this.#previous = undefined;
  }

  /** Serve nothing, and delete the cache folder. */
  clear(): void {
    this.withdraw();
    this.#state = {};
    fs.rmSync(this.#dir, { recursive: true, force: true });
  }

  /**
   * Where a served file is: the current build's, else the previous one's.
   *
   * @param file - Its name.
   * @returns Its path, or undefined when no served build has it.
   */
  filePath(file: string): string | undefined {
    const previous = previousServed(this.#state, this.#now())
      ? this.#previous
      : undefined;
    const owner = [this.#current, previous].find(
      (build) => build && this.#kind.filesOf(build).includes(file),
    );
    return owner && buildFilePath(this.#dir, owner, file);
  }
}
