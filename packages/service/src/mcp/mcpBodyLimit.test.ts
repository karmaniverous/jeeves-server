/**
 * `/mcp`'s body limit: the base64 length of the `fileCreate` cap (rounded up to whole 4-character groups) plus the envelope allowance.
 */

import { expect, it } from 'vitest';

import { MCP_ENVELOPE_BYTES, mcpBodyLimit } from './mcpBodyLimit.js';

it.each([
  [1024 * 1024, 1_398_104],
  [300, 400],
  [301, 404],
  [1, 4],
])(
  'fits %i decoded bytes as base64 (%i characters) and the envelope',
  (bytes, base64) => {
    expect(Buffer.alloc(bytes).toString('base64')).toHaveLength(base64);
    expect(mcpBodyLimit(bytes)).toBe(base64 + MCP_ENVELOPE_BYTES);
  },
);
