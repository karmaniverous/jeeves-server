/**
 * Whether a server's version lies in the plugin's `jeevesServer` range: comparators (`>=`, `>`, `<=`, `<`, `=`) joined by spaces, sets joined by `||`, compared by semver precedence. A prerelease is compared like any version (the range `>=3.20.0-0` admits `3.21.0-rc.1`). Pure; the hooks bundle no semver library.
 *
 * @packageDocumentation
 */

/** A parsed version. */
interface Version {
  core: [number, number, number];
  pre: string[];
}

const VERSION = /^v?(\d+)\.(\d+)\.(\d+)(?:-([\w.-]+))?(?:\+[\w.-]+)?$/;

/**
 * Parses a version.
 *
 * @param text - `1.2.3`, `1.2.3-rc.1`, `1.2.3+build`.
 * @returns The version, or `null` when it isn't one.
 */
const parse = (text: string): Version | null => {
  const match = VERSION.exec(text.trim());
  if (match === null) return null;
  // The prerelease group is optional: absent, it is undefined, never ''.
  return {
    core: [Number(match[1]), Number(match[2]), Number(match[3])],
    pre: match[4] ? match[4].split('.') : [],
  };
};

/**
 * Compares two prerelease identifiers by semver precedence.
 *
 * @param a - One.
 * @param b - The other.
 * @returns Negative, zero or positive.
 */
const comparePart = (a: string, b: string): number => {
  const numeric = /^\d+$/;
  if (numeric.test(a) && numeric.test(b)) return Number(a) - Number(b);
  if (numeric.test(a)) return -1;
  if (numeric.test(b)) return 1;
  return a < b ? -1 : a > b ? 1 : 0;
};

/**
 * Compares two versions by semver precedence.
 *
 * @param a - One.
 * @param b - The other.
 * @returns Negative, zero or positive.
 */
const compareVersions = (a: Version, b: Version): number => {
  for (let i = 0; i < 3; i++)
    if (a.core[i] !== b.core[i]) return a.core[i] - b.core[i];
  if (a.pre.length === 0 || b.pre.length === 0)
    return b.pre.length - a.pre.length;
  for (let i = 0; i < Math.min(a.pre.length, b.pre.length); i++) {
    const order = comparePart(a.pre[i], b.pre[i]);
    if (order !== 0) return order;
  }
  return a.pre.length - b.pre.length;
};

const OPERATOR = /^(>=|<=|>|<|=)/;

/** What each operator accepts of a comparison's result. */
const ACCEPTS: Readonly<Record<string, (order: number) => boolean>> = {
  '>=': (order) => order >= 0,
  '>': (order) => order > 0,
  '<=': (order) => order <= 0,
  '<': (order) => order < 0,
  '=': (order) => order === 0,
};

/**
 * Whether a version satisfies one comparator.
 *
 * @param version - The version.
 * @param comparator - `>=3.20.0-0`, `<4.0.0`, `3.20.0`.
 * @returns Whether it does, or `null` when the comparator can't be read.
 */
const meets = (version: Version, comparator: string): boolean | null => {
  const op = OPERATOR.exec(comparator)?.[0];
  const parsed = parse(comparator.slice(op?.length ?? 0));
  return parsed === null
    ? null
    : ACCEPTS[op ?? '='](compareVersions(version, parsed));
};

/**
 * Whether a version lies in a range.
 *
 * @param version - The server's version.
 * @param range - The plugin's `jeevesServer` range.
 * @returns Whether it does, or `null` when either can't be read.
 */
export const inRange = (version: string, range: string): boolean | null => {
  const parsed = parse(version);
  if (parsed === null) return null;
  let readable = false;
  for (const set of range.split('||')) {
    const results = set
      .trim()
      .split(/\s+/)
      .filter((part) => part !== '')
      .map((part) => meets(parsed, part));
    if (results.length === 0 || results.includes(null)) continue;
    readable = true;
    if (results.every(Boolean)) return true;
  }
  return readable ? false : null;
};
