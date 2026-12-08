/**
 * Wire departures of the new config keys: the three recorded replies that carry the whole runtime config gain `files.textMaxMb` (Decision 111) and `files.uploadLinkTtlMinutes` (Decision 97) in 3.18, and `mcp.allowedOrigins` (3.19 Decision 149) in 3.19, with their defaults, and change in nothing else. Pure data.
 *
 * @packageDocumentation
 */

import type { WireDeparture } from './departuresCommon.js';

/**
 * The decisions that add `files.textMaxMb` and `files.uploadLinkTtlMinutes`
 * (3.18) and `mcp.allowedOrigins` (3.19).
 */
const D111 =
  'Decision 111 (a text-file size ceiling: files.textMaxMb, default 32) and Decision 97 (upload links: files.uploadLinkTtlMinutes, default 15), in 3.18; 3.19 Decision 149 (/mcp accepts any origin: mcp.allowedOrigins, default *)';

/** What the base sent, for every reply that carries the runtime config. */
const BEFORE =
  "The config in the reply had no `files.textMaxMb` or `files.uploadLinkTtlMinutes`; 3.18 adds both keys with their defaults, 32 and 15, beside the other `files` limits. It had no `mcp.allowedOrigins` either; 3.19 adds it with its default, '*', beside the other `mcp` settings.";

/** The guides that describe the change: both releases changed these replies. */
const GUIDES = ['3.18', '3.19'] as const;

/** Config replies that gain the two keys. */
export const CONFIG_DEPARTURES: Readonly<Record<string, WireDeparture>> = {
  'config session': {
    before: BEFORE,
    allowedBy: D111,
    status: 200,
    guides: GUIDES,
    recordSha256:
      'eb6fcc1edd2dac2f8b37f77da84f15705b43c7f8757e4efb820f0fa92281d10d',
  },
  'configApply unknown key': {
    before: BEFORE,
    allowedBy: D111,
    status: 200,
    guides: GUIDES,
    recordSha256:
      '0c07270360f676583fcba8a8f1c757aef8550ce15764ba3ba2f47c07d6082151',
  },
  'configApply valid patch (temp config)': {
    before: BEFORE,
    allowedBy: D111,
    status: 200,
    guides: GUIDES,
    recordSha256:
      '703960a730d89ae003b49c3d96a00d933adfcb4554ee59f7244268df9b5caab2',
  },
};
