/**
 * Wire departures of 3.18's new config key: the three recorded replies that carry the whole runtime config gain `files.textMaxMb` (Decision 111) with its default, and change in nothing else. Pure data.
 *
 * @packageDocumentation
 */

import type { WireDeparture } from './departuresCommon.js';

/** The decision that adds `files.textMaxMb`. */
const D111 =
  'Decision 111 (a text-file size ceiling: files.textMaxMb, default 32)';

/** What the base sent, for every reply that carries the runtime config. */
const BEFORE =
  'The config in the reply had no `files.textMaxMb`; 3.18 adds the key with its default, 32, beside the other `files` limits.';

/** Config replies that gain `files.textMaxMb`. */
export const CONFIG_DEPARTURES: Readonly<Record<string, WireDeparture>> = {
  'config session': {
    before: BEFORE,
    allowedBy: D111,
    status: 200,
    recordSha256:
      '803578c1e821534ca277cd16ceba80702ea9e6a347b19ee7c95564f0789e5091',
  },
  'configApply unknown key': {
    before: BEFORE,
    allowedBy: D111,
    status: 200,
    recordSha256:
      '73caa16003b2a215e7520b1dc2bb39077b7735e06d3ad1a28b4ebb49db9bb8ad',
  },
  'configApply valid patch (temp config)': {
    before: BEFORE,
    allowedBy: D111,
    status: 200,
    recordSha256:
      '5dd0b6594f5d567fa68b8570529054d0da76a8d1eebabf8bf8904611e2cd2a4f',
  },
};
