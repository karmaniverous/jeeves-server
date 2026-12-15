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
    '& "C:\\Program Files\\curl.exe" https://x',
    '"/usr/bin/curl" https://x',
    "'curl' https://x",
  ])('matches %s', (command) => {
    expect(curl.test(command)).toBe(true);
  });

  it.each([
    'curlish https://x',
    'echo curl-like',
    'npm run lint',
    'cat ~/.curlrc',
    'CURL https://x',
    '"curlish" https://x',
    '"/usr/bin/curlx" https://x',
    'x"/usr/bin/curl" https://x',
  ])('leaves %s alone', (command) => {
    expect(curl.test(command)).toBe(false);
  });

  it('matches case-blind with the i flag', () => {
    expect(commandWords(['iwr'], 'i').test('IWR https://x')).toBe(true);
  });

  it.each([
    'gh pr create --body "run curl https://x"',
    'git commit -m "bump curl"',
    'cat tools/curl',
  ])('matches a name in an argument, as accepted: %s', (command) => {
    expect(curl.test(command)).toBe(true);
  });

  it.each([' "a/', " 'a/", ' a/'])(
    'scans a long command of %j starts quickly',
    (start) => {
      const command = start.repeat(300_000);
      const started = performance.now();
      expect(curl.test(command)).toBe(false);
      expect(performance.now() - started).toBeLessThan(1000);
    },
  );
});
