/**
 * What is said of a config file that can't be loaded: a syntax error by its line and never by the text around it (it may be a secret), and nothing of the host's paths where the reader isn't its operator.
 */

import { describe, expect, it } from 'vitest';

import {
  ConfigFileError,
  configProblem,
  jsonProblem,
} from './configFileError.js';

/** The problem `jsonProblem` tells for a text that doesn't parse. */
function problemOf(text: string): string {
  try {
    JSON.parse(text);
  } catch (error) {
    return jsonProblem(text, error);
  }
  throw new Error('the text parses');
}

describe('jsonProblem', () => {
  it('tells the line of an error in the middle, and none of the text', () => {
    const text = `{\n  "port": 1,\n  "auth": {\n    "sessionSecret": hunter2hunter2hunter2\n  }\n}`;
    const problem = problemOf(text);
    expect(problem).toMatch(/^Unexpected token 'h' near line 4$/);
    expect(problem).not.toContain('unter2');
  });

  it('counts from the error, not from the text quoted before it', () => {
    expect(problemOf(`{\n  "a": "0123456789",\n"b": oops-oops-oops\n}`)).toBe(
      "Unexpected token 'o' near line 3",
    );
  });

  it('tells an error in the first characters, where V8 cuts nothing before', () => {
    expect(problemOf('secret-first')).toBe("Unexpected token 's' near line 1");
  });

  it('keeps a message that already gives the position', () => {
    expect(problemOf('{\n"a": 1\n"b": 2}')).toMatch(/position 9/);
    expect(problemOf('{ "port": ')).toBe('Unexpected end of JSON input');
  });
});

describe('configProblem', () => {
  it('leaves the path out of a config error and of a file system error', () => {
    expect(
      configProblem(new ConfigFileError('Bad /etc/x.json: port', 'Bad: port')),
    ).toBe('Bad: port');
    const denied = Object.assign(new Error("EACCES, open '/etc/x.json'"), {
      code: 'EACCES',
    });
    expect(configProblem(denied)).toBe(
      'The config file could not be read (EACCES)',
    );
  });

  it('gives any other message as it is', () => {
    expect(configProblem(new Error('Unknown scope: x'))).toBe(
      'Unknown scope: x',
    );
  });
});
