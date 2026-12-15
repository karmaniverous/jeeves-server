/**
 * Heredocs and PowerShell here-strings for the shell word reader: an opener read where it stands (its delimiter, or a here-string's body as text), and heredoc bodies skipped once their line ends, recorded with the command that opened them. Pure.
 *
 * @packageDocumentation
 */

import { endWord, type Reader, take } from './reader.js';

/** A PowerShell here-string opener: `@'` or `@"` at the end of its line. */
const HERE_STRING = /^@(['"])[ \t]*\r?\n/;

/**
 * Reads a PowerShell here-string at the start of a word, whose body ends
 * at a line that starts with `'@` or `"@`: the body is text.
 *
 * @param reader - The reader, at the `@`.
 * @returns Whether there was one.
 */
export const readHereString = (reader: Reader): boolean => {
  const { text, at } = reader;
  const match = HERE_STRING.exec(text.slice(at, at + 64));
  if (!reader.powershell || reader.started || match === null) return false;
  const end = text.indexOf(`\n${match[1]}@`, at + match[0].length - 1);
  take(reader, '', (end === -1 ? text.length : end + 3) - at);
  return true;
};

/**
 * Reads a heredoc opener (`<<WORD`, `<<-'WORD'`, `<<E"OF"`, `<<\WORD`),
 * whose body is skipped from the next line; the delimiter is the whole word
 * without its quotes and escapes. A here-string (`<<<`) and a `<<` whose
 * word doesn't start with a letter or `_` (`1<<2`) are ordinary text.
 *
 * @param reader - The reader, at the first `<`.
 */
export const readHeredoc = (reader: Reader): void => {
  const { text, at } = reader;
  if (text[at + 2] === '<') {
    take(reader, '<<<');
    return;
  }
  const tabs = text[at + 2] === '-';
  const start = at + (tabs ? 3 : 2);
  const after = text.slice(start).replace(/^[ \t]*/, '');
  const word = after.split(/[\s;&|()<>]/, 1)[0];
  const delimiter = word.replace(/['"\\]/g, '');
  if (!/^[A-Za-z_]/.test(delimiter)) {
    take(reader, '<<');
    return;
  }
  endWord(reader);
  if (reader.start === -1) reader.start = reader.at;
  reader.heredocs.push({ delimiter, tabs, owner: reader.start });
  reader.at = text.length - after.length + word.length;
};

/**
 * Skips the bodies of the heredocs opened on the line just ended, each up
 * to its delimiter line (or the end of the command), and records where
 * they were and which commands opened them.
 *
 * @param reader - The reader, at the start of the next line.
 */
export const skipHeredocBodies = (reader: Reader): void => {
  const { text } = reader;
  for (const { delimiter, tabs, owner } of reader.heredocs) {
    const start = reader.at;
    while (reader.at < text.length) {
      const end = text.indexOf('\n', reader.at);
      const stop = end === -1 ? text.length : end;
      const line = text.slice(reader.at, stop).replace(/\r$/, '');
      reader.at = stop + 1;
      if ((tabs ? line.replace(/^\t+/, '') : line) === delimiter) break;
    }
    reader.bodies.push({ start, end: reader.at, owner });
  }
  reader.heredocs = [];
};
