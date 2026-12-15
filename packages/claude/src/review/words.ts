/**
 * Splits a `Bash` or `PowerShell` command into the words of each simple command, the way a shell would before running it: quotes join words, escapes and line continuations are read, heredoc and here-string bodies and `#` comments are dropped, and commands inside `$(…)` or backticks are read as commands too. Pure.
 *
 * It reads enough of the shell to tell a program's own words from text inside
 * them (a PR body, a commit message), not every rule. Where it can't tell, it
 * reads text as commands rather than skip it.
 *
 * @packageDocumentation
 */

import {
  endCommand,
  endWord,
  newReader,
  type ReadCommand,
  type Reader,
  skipHeredocBodies,
  take,
} from './reader.js';

/** The characters that end a simple command outside quotes. */
const SEPARATORS = new Set([';', '&', '|', '\n']);

/** A PowerShell here-string opener: `@'` or `@"` at the end of its line. */
const HERE_STRING = /^@(['"])[ \t]*\r?\n/;

/**
 * Reads an escape: before a line break (LF or CRLF) it continues the line;
 * otherwise the next character joins the word.
 *
 * @param reader - The reader, at the escape character.
 */
const readEscape = (reader: Reader): void => {
  const { text, at } = reader;
  if (text.startsWith('\r\n', at + 1)) reader.at += 3;
  else if (text[at + 1] === '\n' || at + 1 >= text.length) reader.at += 2;
  else take(reader, text[at + 1], 2);
};

/**
 * Where `$((` ends as arithmetic: past the `))` that closes both its
 * parentheses together. When they close apart (`$((true) )`) it is a
 * subshell in a substitution, and `null` says so.
 *
 * @param text - The command.
 * @param at - The position of the `$`.
 * @returns The end, or `null` when it isn't arithmetic.
 */
const arithmeticEnd = (text: string, at: number): number | null => {
  let depth = 0;
  for (let index = at + 1; index < text.length; index++) {
    if (text[index] === '(') depth++;
    else if (text[index] === ')' && --depth === 1)
      return text[index + 1] === ')' ? index + 2 : null;
  }
  return text.length;
};

/**
 * Reads `${…}` as text, up to its `}`.
 *
 * @param reader - The reader, at the `$`.
 */
const readBraced = (reader: Reader): void => {
  const end = reader.text.indexOf('}', reader.at);
  take(reader, reader.text.slice(reader.at, end === -1 ? undefined : end + 1));
};

/**
 * Reads Bash's `$'…'`: `\` escapes any character, and the `$` goes.
 *
 * @param reader - The reader, at the `$`.
 */
const readAnsiQuoted = (reader: Reader): void => {
  const { text } = reader;
  take(reader, '', 2);
  while (reader.at < text.length && text[reader.at] !== "'") {
    if (text[reader.at] === '\\') take(reader, text[reader.at + 1] ?? '', 2);
    else take(reader, text[reader.at]);
  }
  reader.at += 1;
};

/**
 * Reads the commands inside `$(…)` or Bash backticks into the reader's
 * commands; the current word goes on around it.
 *
 * @param reader - The reader, at the opening.
 * @param open - How many characters open it.
 * @param close - What ends it: `)` or a backtick.
 */
const readSubstitution = (
  reader: Reader,
  open: number,
  close: string,
): void => {
  const { words, word } = reader;
  const start = reader.start === -1 ? reader.at : reader.start;
  reader.words = [];
  reader.word = '';
  reader.started = false;
  reader.start = -1;
  reader.at += open;
  walk(reader, close);
  endCommand(reader);
  reader.words = words;
  reader.word = word;
  reader.started = true;
  reader.start = start;
};

/**
 * Reads a `$`-led form: `$((…))` arithmetic and `${…}` are text, `$(…)` is
 * commands; outside quotes in Bash, `$'…'` and `$"…"` are quotes. Anything
 * else is an ordinary `$`.
 *
 * @param reader - The reader, at the `$`.
 * @param quoted - It is inside double quotes.
 */
const readDollar = (reader: Reader, quoted: boolean): void => {
  const { text, at } = reader;
  const next = text[at + 1];
  const end = text.startsWith('$((', at) ? arithmeticEnd(text, at) : null;
  const bashQuote = !quoted && !reader.powershell;
  if (end !== null) take(reader, text.slice(at, end));
  else if (next === '(') readSubstitution(reader, 2, ')');
  else if (next === '{') readBraced(reader);
  else if (bashQuote && next === "'") readAnsiQuoted(reader);
  else if (bashQuote && next === '"') take(reader, '', 1);
  else take(reader, '$');
};

/**
 * Reads one character inside double quotes: the escape character escapes
 * (in Bash only `"`, `$`, a backtick, `\` and a line break), and `$(…)`
 * and Bash backticks are commands.
 *
 * @param reader - The reader.
 */
const readDoubleQuoted = (reader: Reader): void => {
  const { text, at, escape } = reader;
  const char = text[at];
  const next = text[at + 1] ?? '';
  if (char === escape && (escape === '`' || /^["$`\\\r\n]?$/.test(next)))
    readEscape(reader);
  else if (char === '$') readDollar(reader, true);
  else if (char === '`') readSubstitution(reader, 1, '`');
  else take(reader, char);
};

/**
 * Reads a quoted part of a word, up to its closing quote.
 *
 * @param reader - The reader, at the opening quote.
 */
const readQuoted = (reader: Reader): void => {
  const { text } = reader;
  const quote = text[reader.at];
  take(reader, '', 1);
  while (reader.at < text.length && text[reader.at] !== quote) {
    if (quote === "'") take(reader, text[reader.at]);
    else readDoubleQuoted(reader);
  }
  reader.at += 1;
};

/**
 * Reads a PowerShell here-string at the start of a word, whose body ends
 * at a line that starts with `'@` or `"@`: the body is text.
 *
 * @param reader - The reader, at the `@`.
 * @returns Whether there was one.
 */
const readHereString = (reader: Reader): boolean => {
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
const readHeredoc = (reader: Reader): void => {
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
  reader.heredocs.push({ delimiter, tabs });
  reader.at = text.length - after.length + word.length;
};

/**
 * Reads one character outside quotes, or the form it starts.
 *
 * @param reader - The reader.
 * @returns How it changes the depth of open subshells: 1, -1 or 0.
 */
const readBare = (reader: Reader): number => {
  const { text, at, escape } = reader;
  const char = text[at];
  const next = text[at + 1];
  if (char === escape) readEscape(reader);
  else if (char === '@' && readHereString(reader)) return 0;
  else if (char === "'" || char === '"') readQuoted(reader);
  else if (char === '$') readDollar(reader, false);
  else if (char === '`') readSubstitution(reader, 1, '`');
  else if (char === '<' && next === '<' && !reader.powershell)
    readHeredoc(reader);
  else if (char === '#' && !reader.started) {
    const end = text.indexOf('\n', at);
    reader.at = end === -1 ? text.length : end;
  } else if (reader.powershell && (char === '{' || char === '}')) {
    endCommand(reader);
    reader.at += 1;
  } else if (char === '(' || char === ')') {
    endCommand(reader);
    reader.at += 1;
    return char === '(' ? 1 : -1;
  } else if (SEPARATORS.has(char)) {
    endCommand(reader);
    reader.at += 1;
    if (char === '\n') skipHeredocBodies(reader);
  } else if (/\s/.test(char)) {
    endWord(reader);
    reader.at += 1;
  } else take(reader, char);
  return 0;
};

/**
 * Reads commands until the text ends or, inside a substitution, until its
 * closing `)` or backtick.
 *
 * @param reader - The reader.
 * @param close - What ends a substitution, or `null` at the top.
 */
function walk(reader: Reader, close: string | null): void {
  let depth = 0;
  while (reader.at < reader.text.length) {
    if (reader.text[reader.at] === close && (close === '`' || depth === 0)) {
      endCommand(reader);
      reader.at += 1;
      return;
    }
    depth = Math.max(depth + readBare(reader), 0);
  }
}

/**
 * Each simple command in a shell command, including those inside command
 * substitutions, with where it sits in the text (a command's span holds
 * the substitutions inside its words).
 *
 * @param command - The command, as Claude sent it.
 * @param powershell - It is a PowerShell command: a backtick escapes, `\` is
 *   an ordinary character (`C:\bin\gh.exe`), and `@'…'@` is a here-string.
 * @returns The simple commands.
 */
export const readCommands = (
  command: string,
  powershell = false,
): ReadCommand[] => {
  const reader = newReader(command, powershell);
  walk(reader, null);
  endCommand(reader);
  return reader.commands;
};

/**
 * The words of each simple command in a shell command ({@link readCommands}).
 *
 * @param command - The command, as Claude sent it.
 * @param powershell - It is a PowerShell command.
 * @returns One list of words per simple command, quotes removed.
 */
export const commandWordLists = (
  command: string,
  powershell = false,
): string[][] => readCommands(command, powershell).map(({ words }) => words);
