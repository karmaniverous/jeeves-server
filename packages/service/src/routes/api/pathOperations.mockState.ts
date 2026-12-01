/**
 * State the file and folder operation route tests' mocks read and record: the config `getConfig` returns, the events `logOperationEvent` received and the paths `invalidateListing` received. No imports, so a `vi.mock` factory can load it.
 *
 * @packageDocumentation
 */

/** State the mocked modules read and record. */
export const harnessMocks = {
  /** The config `getConfig` returns. */
  config: {
    roots: {} as Record<string, string>,
    files: {
      createBase64MaxBytes: 1024 * 1024,
      uploadMaxMb: 50,
      copyMaxMb: 100,
    },
    configPath: '',
    exportCachePath: '',
    diagramCachePath: '',
  },
  /** Events `logOperationEvent` received. */
  events: [] as unknown[],
  /** Paths `invalidateListing` received. */
  invalidated: [] as string[],
};
