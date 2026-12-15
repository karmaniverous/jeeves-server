import { describe, expect, it } from 'vitest';

import { commandWords } from './commandWords.js';

const curl = commandWords(['curl', 'wget']);

describe('commandWords', () => {
  it.each([
    'curl -s https://x',
    'cd /tmp && wget https://x',
    'ls; curl https://x',
    'echo $(curl https://x)',
    '/usr/bin/curl https://x',
    '\\curl https://x',
    'C:\\Tools\\curl.exe https://x',
    'curl.exe https://x',
    'curl',
  ])('matches %s', (command) => {
    expect(curl.test(command)).toBe(true);
  });

  it.each([
    'curlish https://x',
    'echo curl-like',
    'npm run lint',
    'cat ~/.curlrc',
    'CURL https://x',
  ])('leaves %s alone', (command) => {
    expect(curl.test(command)).toBe(false);
  });

  it('matches case-blind with the i flag', () => {
    expect(commandWords(['iwr'], 'i').test('IWR https://x')).toBe(true);
  });

  it('matches a name in a quoted argument, as accepted', () => {
    expect(curl.test('gh pr create --body "run curl https://x"')).toBe(true);
  });
});
