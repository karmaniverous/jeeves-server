/**
 * The key of a link to jeeves-tools: signed under labels of its own, so that no upload link's key could open the route even for the same terms, and bound to the grant it was minted through.
 */

import { expect, it } from 'vitest';

import { issuerLinkKey } from './issuerLinks.js';
import { computeToolsLinkKey } from './toolsLinks.js';

const FILE = 'jeeves-tools-0.13.0.tgz';
const UPLOAD = {
  own: 'jeeves-server:upload-link',
  grant: 'jeeves-server:grant-upload-link',
};

it.each([
  ['an insider or a machine key', { seed: 's', cutoff: '' }],
  ['a grant', { seed: 's', cutoff: '', grantId: 'g' }],
])('is not an upload link’s for the same terms (%s)', (_who, signer) => {
  const key = computeToolsLinkKey(signer, FILE, '9');
  expect(key).toMatch(/^[0-9a-f]{32}$/);
  expect(key).not.toBe(issuerLinkKey(signer, UPLOAD, `${FILE}|9`));
});

it('is another for each grant', () => {
  const keyOf = (grantId: string) =>
    computeToolsLinkKey({ seed: 's', cutoff: '', grantId }, FILE, '9');
  expect(keyOf('g')).not.toBe(keyOf('h'));
});
