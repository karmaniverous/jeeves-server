/**
 * Wire departures of 3.18's new config keys: the three recorded replies that carry the whole runtime config gain `files.textMaxMb` (Decision 111) and `files.uploadLinkTtlMinutes` (Decision 97) with their defaults, and change in nothing else. Pure data.
 *
 * @packageDocumentation
 */

import type { WireDeparture } from './departuresCommon.js';

/** The decisions that add `files.textMaxMb` and `files.uploadLinkTtlMinutes`. */
const D111 =
  'Decision 111 (a text-file size ceiling: files.textMaxMb, default 32) and Decision 97 (upload links: files.uploadLinkTtlMinutes, default 15)';

/** What the base sent, for every reply that carries the runtime config. */
const BEFORE =
  'The config in the reply had no `files.textMaxMb` or `files.uploadLinkTtlMinutes`; 3.18 adds both keys with their defaults, 32 and 15, beside the other `files` limits.';

/** Config replies that gain the two keys. */
export const CONFIG_DEPARTURES: Readonly<Record<string, WireDeparture>> = {
  'config session': {
    before: BEFORE,
    allowedBy: D111,
    status: 200,
    recordSha256:
      '174dc9408a1198678c4a40692900c3119f999a694b571dd5553c273293a7befe',
  },
  'configApply unknown key': {
    before: BEFORE,
    allowedBy: D111,
    status: 200,
    recordSha256:
      '6fadca16eb6bab08c4ac0ad42a4cccf09742edb11c981b7cdfc885e3039172e3',
  },
  'configApply valid patch (temp config)': {
    before: BEFORE,
    allowedBy: D111,
    status: 200,
    recordSha256:
      '00444d1578ca387c5200ea37fece4525ecc298ab3f59ff6af6eceb19dc9f1abe',
  },
};
