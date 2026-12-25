/**
 * The 3.17 config keys (next-api.md, Config keys; Decision 53): a partly
 * written block's defaults, each limit's ceiling (accepted at it, refused above
 * it), and the insider and server-wide session and MCP-seed fields.
 */

import { describe, expect, it } from 'vitest';

import { CONFIG_LIMIT_CEILINGS } from './catalog/limits.js';
import { jeevesConfigSchema } from './schema.js';

const minimal = {
  chromePath: '/usr/bin/chromium',
  auth: { modes: ['keys'] },
  keys: { primary: 'a'.repeat(64) },
};

/** Parse `minimal` with `extra` merged in. */
const parse = (extra: Record<string, unknown>) =>
  jeevesConfigSchema.safeParse({ ...minimal, ...extra });

describe('3.17 config blocks', () => {
  it('keep the defaults of the keys a partly written block leaves out', () => {
    const defaults = jeevesConfigSchema.parse(minimal);
    const config = jeevesConfigSchema.parse({
      ...minimal,
      files: { uploadMaxMb: 10, copyMaxMb: 7 },
      diagrams: { render: { timeoutMs: 5000 } },
    });
    expect(config.files).toEqual({
      ...defaults.files,
      uploadMaxMb: 10,
      copyMaxMb: 7,
    });
    expect(config.diagrams.render).toEqual({
      ...defaults.diagrams.render,
      timeoutMs: 5000,
    });
  });

  const limits: [string, (value: number) => Record<string, unknown>, number][] =
    [
      [
        'mcp.maxImageBytes',
        (v) => ({ mcp: { maxImageBytes: v } }),
        CONFIG_LIMIT_CEILINGS.mcpMaxImageBytes,
      ],
      [
        'mcp.maxTextBytes',
        (v) => ({ mcp: { maxTextBytes: v } }),
        CONFIG_LIMIT_CEILINGS.mcpMaxTextBytes,
      ],
      [
        'files.createBase64MaxBytes',
        (v) => ({ files: { createBase64MaxBytes: v } }),
        CONFIG_LIMIT_CEILINGS.filesCreateBase64MaxBytes,
      ],
      [
        'files.uploadMaxMb',
        (v) => ({ files: { uploadMaxMb: v } }),
        CONFIG_LIMIT_CEILINGS.filesUploadMaxMb,
      ],
      [
        'files.downloadLinkTtlMinutes',
        (v) => ({ files: { downloadLinkTtlMinutes: v } }),
        CONFIG_LIMIT_CEILINGS.filesDownloadLinkTtlMinutes,
      ],
      [
        'files.uploadLinkTtlMinutes',
        (v) => ({ files: { uploadLinkTtlMinutes: v } }),
        CONFIG_LIMIT_CEILINGS.filesUploadLinkTtlMinutes,
      ],
      [
        'files.textMaxMb',
        (v) => ({ files: { textMaxMb: v } }),
        CONFIG_LIMIT_CEILINGS.filesTextMaxMb,
      ],
      [
        'diagrams.render.timeoutMs',
        (v) => ({ diagrams: { render: { timeoutMs: v } } }),
        CONFIG_LIMIT_CEILINGS.diagramsRenderTimeoutMs,
      ],
      [
        'diagrams.render.maxSourceBytes',
        (v) => ({ diagrams: { render: { maxSourceBytes: v } } }),
        CONFIG_LIMIT_CEILINGS.diagramsRenderMaxSourceBytes,
      ],
      [
        'diagrams.render.maxConcurrent',
        (v) => ({ diagrams: { render: { maxConcurrent: v } } }),
        CONFIG_LIMIT_CEILINGS.diagramsRenderMaxConcurrent,
      ],
    ];

  it.each(limits)(
    '%s: accepted up to its ceiling, refused above it or at zero',
    (key, at, ceiling) => {
      expect(parse(at(ceiling)).success).toBe(true);
      expect(parse(at(1)).success).toBe(true);
      for (const bad of [ceiling + 1, 0]) {
        const result = parse(at(bad));
        expect(result.success).toBe(false);
        expect(result.error?.issues.map((i) => i.path.join('.'))).toEqual([
          key,
        ]);
      }
    },
  );

  it('take no ceiling on files.copyMaxMb or browse.sortCacheSeconds', () => {
    expect(
      parse({
        files: { copyMaxMb: 10_000 },
        browse: { sortCacheSeconds: 86_400 },
      }).success,
    ).toBe(true);
  });
});

describe('session and MCP-seed fields', () => {
  const time = '2026-11-30T10:00:00.000Z';

  it('accept the insider fields and the server-wide cut-off', () => {
    const config = jeevesConfigSchema.parse({
      ...minimal,
      auth: { modes: ['keys'], sessionsValidFrom: '2026-11-30T12:00:00+02:00' },
      insiders: {
        'ann@example.com': {
          mcpSeed: 'f'.repeat(64),
          mcpKeyCreatedAt: time,
          sessionsValidFrom: time,
        },
      },
    });
    expect(config.auth.sessionsValidFrom).toBe('2026-11-30T12:00:00+02:00');
    expect(config.insiders['ann@example.com']).toEqual({
      mcpSeed: 'f'.repeat(64),
      mcpKeyCreatedAt: time,
      sessionsValidFrom: time,
    });
  });

  it.each([
    [
      'auth.sessionsValidFrom',
      { auth: { modes: ['keys'], sessionsValidFrom: 'yesterday' } },
    ],
    [
      'insiders.ann@example.com.sessionsValidFrom',
      { insiders: { 'ann@example.com': { sessionsValidFrom: '2026-11-30' } } },
    ],
    [
      'insiders.ann@example.com.mcpKeyCreatedAt',
      { insiders: { 'ann@example.com': { mcpKeyCreatedAt: 'now' } } },
    ],
    [
      'insiders.ann@example.com.mcpSeed',
      { insiders: { 'ann@example.com': { mcpSeed: '' } } },
    ],
  ])('refuses a bad %s', (key, extra) => {
    const result = parse(extra);
    expect(result.error?.issues.map((i) => i.path.join('.'))).toEqual([key]);
  });
});
