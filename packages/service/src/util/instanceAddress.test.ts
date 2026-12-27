/**
 * The instance's address as its Claude plugin writes it: the plugin takes an answer for its own by it, so both are compared here.
 */

import { describe, expect, it } from 'vitest';

import { instanceAddress } from './instanceAddress.js';

describe('instanceAddress', () => {
  it.each([
    ['https://jeeves.example.com', 'https://jeeves.example.com'],
    ['https://Jeeves.example.com/', 'https://jeeves.example.com'],
    ['https://example.com:8443/jeeves//', 'https://example.com:8443/jeeves'],
  ])('writes %s as %s', (publicUrl, address) => {
    expect(instanceAddress(publicUrl)).toBe(address);
  });

  it.each([undefined, '', 'http://example.com', 'https://a:b@example.com'])(
    'gives none for %s',
    (publicUrl) => {
      expect(instanceAddress(publicUrl)).toBeUndefined();
    },
  );
});
