/**
 * Splits a `Bash` or `PowerShell` command into the words of each simple command, the way a shell would before running it: quotes join words and are removed, the escape character (`\` in Bash, a backtick in PowerShell) escapes and before a newline continues the line, heredoc bodies and `#` comments are dropped, and `;`, `&`, `|`, `(`, `)` and newlines outside quotes end a command. Pure.
 *
 * It reads enough of the shell to tell a program's own words from text inside
 * them (a PR body, a commit message), not every rule: a command inside a
 * quoted `$(…)` stays one word.
 *
 * @packageDocumentation
 */

/** A heredoc's start: `<<EOF`, `<<-EOF`, `<<'EOF'`, `<< "EOF"`. */
const HEREDOC = /<<-?[ \t]*(['"]?)([\w-]+)\1/g;

/** The characters that end a simple command outside quotes. */
const SEPARATORS = new Set([';', '&', '|', '(', ')', '\n']);

/**
 * The command without its heredoc bodies: each body's lines, up to its
 * terminator line, are dropped; the line that opens it stays.
 *
 * @param command - The command.
 * @returns The command without heredoc bodies.
 */
export const dropHeredocs = (command: string): string => {
  const lines = command.split('\n');
  const kept: string[] = [];
  let terminators: string[] = [];
  for (const line of lines) {
    if (terminators.length > 0) {
      if (line.trim() === terminators[0]) terminators = terminators.slice(1);
      continue;
    }
    kept.push(line);
    terminators = [...line.matchAll(HEREDOC)].map((match) => match[2]);
  }
  return kept.join('\n');
};

/** What the reader is inside. */
type Quote = null | "'" | '"';

/** The reader's state while it walks a command. */
interface Reader {
  commands: string[][];
  words: string[];
  word: string;
  /** A word has started, so an empty quoted word (`""`) still counts. */
  started: boolean;
  quote: Quote;
  /** The escape character: `\` in Bash, a backtick in PowerShell. */
  escape: string;
}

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
 * Adds a character to the current word.
 *
 * @param reader - The reader.
 * @param char - The character.
 */
const add = (reader: Reader, char: string): void => {
  reader.word += char;
  reader.started = true;
};

/**
 * Reads one character inside quotes.
 *
 * @param reader - The reader.
 * @param char - The character.
 * @param next - The character after it.
 * @returns How many characters were read.
 */
const readQuoted = (reader: Reader, char: string, next: string): number => {
  if (char === reader.quote) {
    reader.quote = null;
    return 1;
  }
  if (
    reader.quote === '"' &&
    char === reader.escape &&
    `"$\n${reader.escape}`.includes(next)
  ) {
    if (next !== '\n') add(reader, next);
    return 2;
  }
  add(reader, char);
  return 1;
};

/**
 * Reads one character outside quotes.
 *
 * @param reader - The reader.
 * @param text - The command.
 * @param at - The character's index.
 * @returns How many characters were read.
 */
const readBare = (reader: Reader, text: string, at: number): number => {
  const char = text[at];
  if (char === reader.escape) {
    if (at + 1 < text.length && text[at + 1] !== '\n')
      add(reader, text[at + 1]);
    return 2;
  }
  if (char === "'" || char === '"') {
    reader.quote = char;
    reader.started = true;
    return 1;
  }
  if (char === '#' && !reader.started) {
    const end = text.indexOf('\n', at);
    return (end === -1 ? text.length : end) - at;
  }
  if (SEPARATORS.has(char)) endCommand(reader);
  else if (/\s/.test(char)) endWord(reader);
  else add(reader, char);
  return 1;
};

/**
 * The words of each simple command in a shell command.
 *
 * @param command - The command, as Claude sent it.
 * @param powershell - It is a PowerShell command: a backtick escapes, and `\`
 *   is an ordinary character (`C:\bin\gh.exe`).
 * @returns One list of words per simple command, quotes removed.
 */
export const commandWordLists = (
  command: string,
  powershell = false,
): string[][] => {
  const text = dropHeredocs(command);
  const reader: Reader = {
    commands: [],
    words: [],
    word: '',
    started: false,
    quote: null,
    escape: powershell ? '`' : '\\',
  };
  for (let at = 0; at < text.length;) {
    at +=
      reader.quote === null
        ? readBare(reader, text, at)
        : readQuoted(reader, text[at], text[at + 1] ?? '');
  }
  endCommand(reader);
  return reader.commands;
};
