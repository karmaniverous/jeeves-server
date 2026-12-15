/**
 * Matches a program run in a shell command (`curl`, `rg`, …): as a word of its own, after a separator, by name or by path (quoted too), with or without `.exe`. It reads the whole command, so a name in a quoted argument (`"bump curl"`), or a path whose last part is the name (`scripts/find`), matches too, which the hooks accept: a reminder is capped and a denial needs an instance URL as well. Pure.
 *
 * @packageDocumentation
 */

/**
 * An optional path before the name: unquoted, or opened by a quote, where a
 * folder may hold spaces (`"C:\\Program Files\\curl.exe"`); a quote alone
 * (`'curl'`) has no folder. A quoted folder stops at the next quote of its
 * kind, and an unquoted one at the next separator, so runs of one kind never
 * overlap and a long command scans in linear time.
 */
const PATH = `(?:"[^"\\n]*[\\\\/]|'[^'\\n]*[\\\\/]|["']|[^\\s;&|(\`$'"]*[\\\\/])?`;

/**
 * An expression for a command that runs one of the programs.
 *
 * @param programs - Their names (`curl`, `invoke-webrequest`).
 * @param flags - Expression flags (`i` for PowerShell's case-blind names).
 * @param then - An expression the program's arguments must start with
 *   (`\\s+pr\\s+create`); none by default.
 * @returns The expression.
 */
export const commandWords = (
  programs: readonly string[],
  flags = '',
  then = '',
): RegExp =>
  new RegExp(
    `(?:^|[\\s;&|(\`$])${PATH}(?:${programs.join('|')})(?:\\.exe)?["']?(?=\\s|$)${then}`,
    flags,
  );
