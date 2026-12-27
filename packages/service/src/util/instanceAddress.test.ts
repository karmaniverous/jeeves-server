/**
 * The instance's address against the one its Claude plugin is generated with: the plugin takes an answer for its own only when both are the same text.
 */

import {
  generate,
  readPackageFiles,
} from '@karmaniverous/jeeves-server-claude';
import { describe, expect, it } from 'vitest';

import { instanceAddress } from './instanceAddress.js';

const packageFiles = await readPackageFiles();

/** The address in the plugin of an instance at `publicUrl`. */
const inPlugin = (publicUrl: string): string =>
  generate({
    packageVersion: '0.0.0',
    packageFiles,
    generalSkills: {},
    publicUrl,
    brandingName: 'Jeeves',
    description: 'x',
  }).instance.publicUrl;

describe('instanceAddress', () => {
  it.each([
    'https://jeeves.example.com',
    'https://Jeeves.example.com/',
    'https://jeeves.example.com:443',
    'https://example.com:8443/jeeves//',
  ])('writes %s as the plugin does', (publicUrl) => {
    expect(instanceAddress(publicUrl)).toBe(inPlugin(publicUrl));
  });

  it.each([undefined, '', 'http://example.com', 'https://a:b@example.com'])(
    'gives none for %s',
    (publicUrl) => {
      expect(instanceAddress(publicUrl)).toBeUndefined();
    },
  );
});
