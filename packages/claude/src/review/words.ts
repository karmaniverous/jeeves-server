/**
 * Splits a `Bash` or `PowerShell` command into the words of each simple command, the way a shell would before running it: quotes join words, escapes and line continuations are read, heredoc and here-string bodies and `#` comments are dropped, and commands inside `$(…)` or backticks are read as commands too. Pure.
 *
 * It reads enough of the shell to tell a program's own words from text inside
 * them (a PR body, a commit message), not every rule. Where it can't tell, it
 * reads text as commands rather than skip it.
 *
 * @packageDocumentation
 */

import { newReader, type Reader, skipHeredocBodies } from './reader.js';

/** The characters that end a simple command outside quotes. */
const SEPARATORS = new Set([';', '&', '|', '\n']);

/** A heredoc opener, or a here-string (`<<<`). */
const HEREDOC = /^<<(<?)(-?)[ \t]*(['"]?)\\?([A-Za-z_][\w.-]*)\3/;

/** A PowerShell here-string opener: `@'` or `@"` at the end of its line. */
const HERE_STRING = /^@(['"])[ \t]*\r?\n/;

/**
 * Ends the current word.
 *
 * @param reader - The reader.
 */
const endWord = (reader: Reader): void => {
  if (reader.started) reader.words.push(reader.word);
  reader.word = '';
  reader.started = false;
};

/**
 * Ends the current simple command.
 *
 * @param reader - The reader.
 */
const endCommand = (reader: Reader): void => {
  endWord(reader);
  if (reader.words.length > 0) reader.commands.push(reader.words);
  reader.words = [];
};

/**
 * Adds text to the current word and moves past it.
 *
 * @param reader - The reader.
 * @param text - The text.
 * @param length - How many characters it takes in the command.
 */
const take = (reader: Reader, text: string, length = text.length): void => {
  reader.word += text;
  reader.started = true;
  reader.at += length;
};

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
 * Reads `$((…))` arithmetic as text, up to its `))`.
 *
 * @param reader - The reader, at the `$`.
 */
const readArithmetic = (reader: Reader): void => {
  const end = reader.text.indexOf('))', reader.at);
  const stop = end === -1 ? reader.text.length : end + 2;
  take(reader, reader.text.slice(reader.at, stop));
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
  reader.words = [];
  reader.word = '';
  reader.started = false;
  reader.at += open;
  walk(reader, close);
  endCommand(reader);
  reader.words = words;
  reader.word = word;
  reader.started = true;
};

/**
 * Reads a `$`-led form: `$((…))` arithmetic is text, `$(…)` is commands,
 * anything else an ordinary `$`.
 *
 * @param reader - The reader, at the `$`.
 */
const readDollar = (reader: Reader): void => {
  const { text, at } = reader;
  if (text.startsWith('$((', at)) readArithmetic(reader);
  else if (text[at + 1] === '(') readSubstitution(reader, 2, ')');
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
  else if (char === '$') readDollar(reader);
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
 * Reads a heredoc opener (`<<WORD`, `<<-'WORD'`, `<<\WORD`), whose body is
 * skipped from the next line. A here-string (`<<<`) is an ordinary word.
 *
 * @param reader - The reader, at the first `<`.
 */
const readHeredoc = (reader: Reader): void => {
  const { text, at } = reader;
  const match = HEREDOC.exec(text.slice(at, at + 140));
  if (match === null || match[1] === '<') {
    take(reader, match === null ? '<<' : '<<<');
    return;
  }
  endWord(reader);
  reader.heredocs.push({ delimiter: match[4], tabs: match[2] === '-' });
  reader.at += match[0].length;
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
  else if (char === '$') readDollar(reader);
  else if (char === '`') readSubstitution(reader, 1, '`');
  else if (char === '<' && next === '<' && !reader.powershell)
    readHeredoc(reader);
  else if (char === '#' && !reader.started) {
    const end = text.indexOf('\n', at);
    reader.at = end === -1 ? text.length : end;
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
      reader.at += 1;
      return;
    }
    depth = Math.max(depth + readBare(reader), 0);
  }
}

/**
 * The words of each simple command in a shell command, including those
 * inside command substitutions.
 *
 * @param command - The command, as Claude sent it.
 * @param powershell - It is a PowerShell command: a backtick escapes, `\` is
 *   an ordinary character (`C:\bin\gh.exe`), and `@'…'@` is a here-string.
 * @returns One list of words per simple command, quotes removed.
 */
export const commandWordLists = (
  command: string,
  powershell = false,
): string[][] => {
  const reader = newReader(command, powershell);
  walk(reader, null);
  endCommand(reader);
  return reader.commands;
};
