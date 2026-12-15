/**
 * The state of the shell word reader (`readCommands`) as it walks a command: words and commands (with where they sit in the text) as they end, and heredoc bodies skipped once the line that opens them ends. Pure.
 *
 * @packageDocumentation
 */

/** A heredoc whose body starts on the next line. */
interface Heredoc {
  /** The line that ends the body. */
  delimiter: string;
  /** Leading tabs are stripped from body lines (`<<-`). */
  tabs: boolean;
  /** Where the command that opened it starts. */
  owner: number;
}

/** A simple command: its words, and where it starts and ends in the text. */
export interface ReadCommand {
  /** Its words, quotes removed. */
  words: string[];
  /** Where its first word starts. */
  start: number;
  /** Where it ends (its separator, or the end of the text). */
  end: number;
}

/** A stretch of the command's text. */
export interface Span {
  /** Where it starts. */
  start: number;
  /** Where it ends. */
  end: number;
}

/**
 * A skipped heredoc body (up to past its delimiter line), and the command
 * that opened it.
 */
export interface HeredocBody extends Span {
  /** Where the command that opened it starts. */
  owner: number;
}

/** The reader's state while it walks a command. */
export interface Reader {
  /** The command. */
  text: string;
  /** The next character to read. */
  at: number;
  /** It is a PowerShell command. */
  powershell: boolean;
  /** The escape character: `\` in Bash, a backtick in PowerShell. */
  escape: string;
  /** The simple commands read so far. */
  commands: ReadCommand[];
  /** Where the current command started, or -1 before its first word. */
  start: number;
  /** The current command's words. */
  words: string[];
  /** The current word. */
  word: string;
  /** A word has started, so an empty quoted word (`""`) still counts. */
  started: boolean;
  /** Heredocs opened on the current line. */
  heredocs: Heredoc[];
  /** The heredoc bodies skipped so far. */
  bodies: HeredocBody[];
  /** The `#` comments skipped so far. */
  comments: Span[];
}

/**
 * A reader at the start of a command.
 *
 * @param text - The command.
 * @param powershell - It is a PowerShell command.
 * @returns The reader.
 */
export const newReader = (text: string, powershell: boolean): Reader => ({
  text,
  at: 0,
  powershell,
  escape: powershell ? '`' : '\\',
  commands: [],
  start: -1,
  words: [],
  word: '',
  started: false,
  heredocs: [],
  bodies: [],
  comments: [],
});

/**
 * Ends the current word.
 *
 * @param reader - The reader.
 */
export const endWord = (reader: Reader): void => {
  if (reader.started) reader.words.push(reader.word);
  reader.word = '';
  reader.started = false;
};

/**
 * Ends the current simple command.
 *
 * @param reader - The reader.
 */
export const endCommand = (reader: Reader): void => {
  endWord(reader);
  const { words, start, at } = reader;
  if (words.length > 0) reader.commands.push({ words, start, end: at });
  reader.words = [];
  reader.start = -1;
};

/**
 * Adds text to the current word and moves past it.
 *
 * @param reader - The reader.
 * @param text - The text.
 * @param length - How many characters it takes in the command.
 */
export const take = (
  reader: Reader,
  text: string,
  length = text.length,
): void => {
  if (reader.start === -1) reader.start = reader.at;
  reader.word += text;
  reader.started = true;
  reader.at += length;
};
