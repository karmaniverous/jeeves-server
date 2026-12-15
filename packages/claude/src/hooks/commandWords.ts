/**
 * Matches a program run in a shell command (`curl`, `rg`, …): as a word of its own, after a separator, by name or by path, with or without `.exe`. It reads the whole command, so a name in a quoted argument matches too, which the hooks accept: a reminder is capped and a denial needs an instance URL as well. Pure.
 *
 * @packageDocumentation
 */

/**
 * An expression for a command that runs one of the programs.
 *
 * @param programs - Their names (`curl`, `invoke-webrequest`).
 * @param flags - Expression flags (`i` for PowerShell's case-blind names).
 * @returns The expression.
 */
export const commandWords = (programs: readonly string[], flags = ''): RegExp =>
  new RegExp(
    `(?:^|[\\s;&|(\`$])(?:[^\\s;&|(\`$'"]*[\\\\/])?(?:${programs.join('|')})(?:\\.exe)?(?=\\s|$)`,
    flags,
  );
