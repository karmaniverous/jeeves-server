/** Types for pino-roll 4, which ships none: only what the server uses. */
declare module 'pino-roll' {
  import type { EventEmitter } from 'node:events';

  /** The SonicBoom stream pino-roll returns. */
  export interface RollStream extends EventEmitter {
    /** The open file; negative until it is open. */
    fd: number;
    write(line: string): boolean;
    end(): void;
    /** Write what is buffered now; throws when no file is open. */
    flushSync(): void;
  }

  export interface PinoRollOptions {
    file: string;
    /** `<n>b`, `<n>k`, `<n>m` or `<n>g`; a bare number means megabytes. */
    size: string;
    frequency: 'daily' | 'hourly' | number;
    /** A date-fns format. */
    dateFormat: string;
    limit: {
      /** Files kept besides the current one. */
      count: number;
      /** Delete the files of earlier runs too. */
      removeOtherLogFiles: boolean;
    };
    mkdir: boolean;
  }

  export default function pinoRoll(
    options: PinoRollOptions,
  ): Promise<RollStream>;
}
