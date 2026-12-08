/**
 * The 3.17 config keys (next-api.md, Config keys; Decision 53): each block's
 * defaults when left out, each limit's ceiling (accepted at it, refused above
 * it), `mcp.scopes` named references, and the insider and server-wide
 * session and MCP-seed fields.
 */

import { describe, expect, it } from 'vitest';

import { CONFIG_LIMIT_CEILINGS } from './catalog/limits.js';
import { jeevesConfigSchema } from './schema.js';

const minimal = {
  chromePath: '/usr/bin/chromium',
  auth: { modes: ['keys'] },
  keys: { primary: 'a'.repeat(64) },
};

const MiB = 1024 * 1024;

/** Parse `minimal` with `extra` merged in. */
const parse = (extra: Record<string, unknown>) =>
  jeevesConfigSchema.safeParse({ ...minimal, ...extra });

describe('3.17 config blocks', () => {
  it('default every key when the blocks are left out', () => {
    const config = jeevesConfigSchema.parse(minimal);
    expect({
      mcp: config.mcp,
      files: config.files,
      diagrams: config.diagrams,
      browse: config.browse,
    }).toEqual({
      mcp: { maxImageBytes: 5 * MiB, maxTextBytes: MiB, allowedOrigins: '*' },
      files: {
        createBase64MaxBytes: MiB,
        uploadMaxMb: 50,
        downloadLinkTtlMinutes: 60,
        uploadLinkTtlMinutes: 15,
        textMaxMb: 32,
      },
      diagrams: {
        render: {
          timeoutMs: 30_000,
          maxSourceBytes: 256 * 1024,
          maxConcurrent: 4,
        },
      },
      browse: { sortCacheSeconds: 30 },
    });
  });

  it('default the keys a partly written block leaves out', () => {
    const config = jeevesConfigSchema.parse({
      ...minimal,
      files: { uploadMaxMb: 10, copyMaxMb: 7 },
      diagrams: { render: { timeoutMs: 5000 } },
    });
    expect(config.files).toEqual({
      createBase64MaxBytes: MiB,
      uploadMaxMb: 10,
      copyMaxMb: 7,
      downloadLinkTtlMinutes: 60,
      uploadLinkTtlMinutes: 15,
      textMaxMb: 32,
    });
    expect(config.diagrams.render).toEqual({
      timeoutMs: 5000,
      maxSourceBytes: 256 * 1024,
      maxConcurrent: 4,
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

  it('give the ceilings of the spec', () => {
    expect(CONFIG_LIMIT_CEILINGS).toEqual({
      mcpMaxImageBytes: 5 * MiB,
      mcpMaxTextBytes: 5 * MiB,
      filesCreateBase64MaxBytes: MiB,
      filesUploadMaxMb: 100,
      filesDownloadLinkTtlMinutes: 1440,
      filesUploadLinkTtlMinutes: 60,
      filesTextMaxMb: 128,
      diagramsRenderTimeoutMs: 60_000,
      diagramsRenderMaxSourceBytes: MiB,
      diagramsRenderMaxConcurrent: 16,
    });
  });

  it('take no ceiling on files.copyMaxMb or browse.sortCacheSeconds', () => {
    expect(
      parse({
        files: { copyMaxMb: 10_000 },
        browse: { sortCacheSeconds: 86_400 },
      }).success,
    ).toBe(true);
  });
});

describe('mcp.scopes', () => {
  it.each([
    ['a path', '/j/**'],
    ['a list of paths', ['/j/**', '/c/**']],
    ['allow and deny', { deny: ['/j/config/**'] }],
  ])('accepts %s', (_name, scopes) => {
    expect(parse({ mcp: { scopes } }).success).toBe(true);
  });

  it('accepts a defined scope name and refuses an undefined one', () => {
    const scopes = { 'no-config': { deny: ['/j/config/**'] } };
    expect(parse({ scopes, mcp: { scopes: 'no-config' } }).success).toBe(true);
    const result = parse({ scopes, mcp: { scopes: ['no-config', 'nope'] } });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ['mcp', 'scopes'],
        message: 'Scope "nope" is not defined in the top-level scopes map',
      }),
    ]);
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
