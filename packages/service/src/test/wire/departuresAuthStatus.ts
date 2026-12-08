/**
 * Wire departures of 3.19's `authStatus.via` (spec 3.19 §8.1, Decision 144's Scope): the recorded `authStatus` replies of an identity gain `via`, the identity's kind (`session`, `machineKey`), and change in nothing else. The replies of no identity (none, a bad key, an insider-seed key, a scoped machine key outside its scopes) and of a share key carry no `via` and don't change. Pure data.
 *
 * @packageDocumentation
 */

import type { WireDeparture } from './departuresCommon.js';

/** The spec part that adds `via`. */
const VIA =
  'jeeves-server 3.19.0 spec §8.1 and Scope: authStatus gains via, the caller identity kind, one of the four additions present whether or not the authorization server is enabled (Decision 144)';

/**
 * What the base sent.
 *
 * @param kind - The `via` the reply gains.
 * @returns The text.
 */
const before = (kind: string): string =>
  `The reply had no \`via\`; 3.19 adds \`via: "${kind}"\`, the kind of the identity that called, and nothing else.`;

/** `authStatus` replies that gain `via`. */
export const AUTH_STATUS_DEPARTURES: Readonly<Record<string, WireDeparture>> = {
  'authStatus session': {
    before: before('session'),
    allowedBy: VIA,
    status: 200,
    recordSha256:
      '3049495ffde07692dfd6d53e032d77e625ab71dbba56cdf770a64fb9cd1084d7',
    guides: ['3.19'],
  },
  'authStatus scoped session': {
    before: before('session'),
    allowedBy: VIA,
    status: 200,
    recordSha256:
      '48fa0e20a10dc01c25ecba828c3bcbcb2649436c95f4b34248eaa768719730bf',
    guides: ['3.19'],
  },
  'authStatus machine key': {
    before: before('machineKey'),
    allowedBy: VIA,
    status: 200,
    recordSha256:
      '3c801aa80105b56335f48913cd73d5031b667dab1ec18c83d545eb76ea1292d2',
    guides: ['3.19'],
  },
};
