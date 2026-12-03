/**
 * The MCP-key entries of the server catalog (`mcpKey`, `mcpKeyCreate`, `mcpKeyRotate`; Decisions 33, 35; next-mcp.md, MCP page): read, create on first use and rotate the calling insider's MCP key. Browser sessions only (`SESSION_ONLY`), so a leaked MCP key can never fetch or replace itself. Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { route, SESSION_ONLY } from './route.js';

/** The `/mcp` URL field of every MCP-key reply. */
const mcpUrlSchema = z
  .string()
  .nullable()
  .describe(
    'The public URL of the MCP endpoint (public origin + /mcp), or null when this instance knows no public origin.',
  );

/** `mcpKey` response: the key, or nulls when the insider has none yet. */
export const mcpKeyResponseSchema = z.object({
  /** The MCP key, or null before it is created. */
  key: z
    .string()
    .nullable()
    .describe(
      'The MCP key of the calling insider (send as Authorization: Bearer), or null when none has been created.',
    ),
  /** When the key was created or last rotated (ISO), or null. */
  createdAt: z
    .string()
    .nullable()
    .describe('When the key was created or last rotated (ISO time), or null.'),
  url: mcpUrlSchema,
});

/** `mcpKeyCreate` and `mcpKeyRotate` response: the key, always present. */
export const mcpKeyIssuedResponseSchema = z.object({
  /** The MCP key. */
  key: z
    .string()
    .describe(
      'The MCP key of the calling insider (send as Authorization: Bearer).',
    ),
  /** When the key was created or last rotated (ISO). */
  createdAt: z
    .string()
    .describe('When the key was created or last rotated (ISO time).'),
  url: mcpUrlSchema,
});

/** The MCP-key entries. */
export const MCP_KEY_ENTRIES = [
  {
    ...route('mcpKey', 'GET', '/api/mcp-key'),
    response: mcpKeyResponseSchema,
    auth: SESSION_ONLY,
    kind: 'read',
  },
  {
    ...route('mcpKeyCreate', 'POST', '/api/mcp-key'),
    response: mcpKeyIssuedResponseSchema,
    auth: SESSION_ONLY,
    kind: 'write',
  },
  {
    ...route('mcpKeyRotate', 'POST', '/api/mcp-key/rotate'),
    response: mcpKeyIssuedResponseSchema,
    auth: SESSION_ONLY,
    kind: 'destructive',
  },
] as const;
