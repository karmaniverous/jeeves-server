/**
 * A fake `node:child_process` for PlantUML jar tests: its `execFile` runs a synchronous stand-in for the jar when stdin is ended and reports to the callback as Node does. Test-only.
 *
 * @packageDocumentation
 */

/**
 * The stand-in: called with the command, its arguments and its options
 * (stdin as `input`); returns stdout or throws (an error may carry
 * `stdout`, `stderr`, `code`, `killed`).
 */
type FakeJar = (command: string, args: string[], options: object) => unknown;

/**
 * The module `vi.mock('node:child_process', …)` returns.
 *
 * @param jar - The stand-in.
 * @returns A module with `execFile`.
 */
export const fakeChildProcess = (jar: FakeJar) => ({
  execFile: (
    command: string,
    args: string[],
    options: object,
    done: (err: unknown, stdout: Buffer, stderr: Buffer) => void,
  ) => ({
    stdin: {
      on: () => undefined,
      end: (input?: string) => {
        try {
          const stdout = jar(command, args, { ...options, input }) as Buffer;
          done(null, stdout, Buffer.alloc(0));
        } catch (err) {
          const { stdout, stderr } = err as {
            stdout?: Buffer;
            stderr?: Buffer;
          };
          done(err, stdout ?? Buffer.alloc(0), stderr ?? Buffer.alloc(0));
        }
      },
    },
  }),
});
