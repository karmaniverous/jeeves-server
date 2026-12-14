/**
 * `uptimeText`: minutes under an hour, hours under two days, then days.
 */
import { describe, expect, it } from 'vitest';

import { uptimeText } from './uptime';

describe('uptimeText', () => {
  it.each([
    [59, '0 min'],
    [3599, '59 min'],
    [3600, '1 h'],
    [47 * 3600 + 3599, '47 h'],
    [48 * 3600, '2 days'],
  ])('%i s is %s', (seconds, text) => {
    expect(uptimeText(seconds)).toBe(text);
  });
});
