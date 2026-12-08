/**
 * T7 config plumbing: the 3.17 blocks, `auth.sessionsValidFrom` and the
 * insider MCP-seed and session fields reach the runtime config; `copyMaxMb`
 * falls back to `maxZipSizeMb`; `mcp.scopes` resolves like any scope value.
 */

import { describe, expect, it } from 'vitest';

import { buildRuntimeConfig } from './resolve.js';
import { jeevesConfigSchema } from './schema.js';

const MiB = 1024 * 1024;

/** The runtime config of a minimal config with `extra` merged in. */
function runtime(extra: Record<string, unknown> = {}) {
  return buildRuntimeConfig(
    jeevesConfigSchema.parse({
      chromePath: 'chrome',
      auth: { modes: ['keys'] },
      keys: { primary: 'seed' },
      ...extra,
    }),
    '/srv/jeeves',
    '/srv/jeeves/config.json',
  );
}

describe('runtime config: 3.17 blocks', () => {
  it('carry every default when config leaves them out', () => {
    const config = runtime();
    expect({
      mcp: config.mcp,
      files: config.files,
      diagrams: config.diagrams,
      browse: config.browse,
    }).toEqual({
      mcp: {
        maxImageBytes: 5 * MiB,
        maxTextBytes: MiB,
        scopes: null,
        allowedOrigins: '*',
      },
      files: {
        createBase64MaxBytes: MiB,
        uploadMaxMb: 50,
        copyMaxMb: 100,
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
    expect(config).not.toHaveProperty('sessionsValidFrom');
  });

  it('take copyMaxMb from maxZipSizeMb unless set', () => {
    expect(runtime({ maxZipSizeMb: 7 }).files.copyMaxMb).toBe(7);
    expect(
      runtime({ maxZipSizeMb: 7, files: { copyMaxMb: 3 } }).files.copyMaxMb,
    ).toBe(3);
  });

  it('carry configured values', () => {
    const config = runtime({
      mcp: { maxImageBytes: 1000, maxTextBytes: 2000 },
      files: { uploadMaxMb: 5, downloadLinkTtlMinutes: 10 },
      diagrams: { render: { maxSourceBytes: 4096, maxConcurrent: 8 } },
      browse: { sortCacheSeconds: 5 },
    });
    expect(config.mcp).toMatchObject({
      maxImageBytes: 1000,
      maxTextBytes: 2000,
    });
    expect(config.files).toMatchObject({
      uploadMaxMb: 5,
      downloadLinkTtlMinutes: 10,
    });
    expect(config.diagrams.render).toEqual({
      timeoutMs: 30_000,
      maxSourceBytes: 4096,
      maxConcurrent: 8,
    });
    expect(config.browse).toEqual({ sortCacheSeconds: 5 });
  });

  it.each([
    [
      'a scope name',
      {
        scopes: { admin: { allow: ['/j/**'], deny: ['/j/config/**'] } },
        mcp: { scopes: 'admin' },
      },
      { allow: ['/j/**'], deny: ['/j/config/**'] },
    ],
    [
      'allow and deny',
      { mcp: { scopes: { deny: ['/c/secrets/**'] } } },
      { allow: ['/**'], deny: ['/c/secrets/**'] },
    ],
    [
      'a path list',
      { mcp: { scopes: ['/j/**'] } },
      { allow: ['/j/**'], deny: [] },
    ],
  ])('resolve mcp.scopes given as %s', (_name, extra, expected) => {
    expect(runtime(extra).mcp.scopes).toMatchObject(expected);
  });
});

describe('runtime config: session cut-offs and MCP seeds', () => {
  const time = '2026-11-30T10:00:00.000Z';

  it('carry auth.sessionsValidFrom', () => {
    expect(
      runtime({ auth: { modes: ['keys'], sessionsValidFrom: time } })
        .sessionsValidFrom,
    ).toBe(time);
  });

  it('carry the insider fields when set, and add none when not', () => {
    const [ann, bob] = runtime({
      insiders: {
        'Ann@Example.com': {
          mcpSeed: 'mcp',
          mcpKeyCreatedAt: time,
          sessionsValidFrom: time,
        },
        'bob@example.com': {},
      },
    }).resolvedInsiders;
    expect(ann).toEqual({
      email: 'ann@example.com',
      seed: '',
      scopes: null,
      keyCreatedAt: null,
      mcpSeed: 'mcp',
      mcpKeyCreatedAt: time,
      sessionsValidFrom: time,
    });
    expect(bob).toEqual({
      email: 'bob@example.com',
      seed: '',
      scopes: null,
      keyCreatedAt: null,
    });
  });
});
