/**
 * #294: a config file is validated as startup reads it, deprecated keys
 * stripped and `${VAR}` references substituted, whoever validates it.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { jeevesConfigFileSchema, prepareConfigFile } from './configFile.js';
import { jeevesConfigSchema } from './schema.js';

/** A valid file that takes `publicUrl` from the environment. */
const file = () => ({
  chromePath: '/usr/bin/chromium',
  publicUrl: '${WIRE_PUBLIC_URL}',
  auth: { modes: ['keys'] },
  keys: { primary: 'k' },
});

beforeEach(() => {
  vi.stubEnv('WIRE_PUBLIC_URL', 'https://docs.example.com');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('prepareConfigFile (#294)', () => {
  it('substitutes ${VAR}s and leaves the raw object as it was', () => {
    const raw = file();
    expect(prepareConfigFile(raw).publicUrl).toBe('https://docs.example.com');
    expect(raw.publicUrl).toBe('${WIRE_PUBLIC_URL}');
  });

  it('strips each deprecated key, reporting it with its reason', () => {
    const onDeprecated = vi.fn();
    const prepared = prepareConfigFile(
      { ...file(), mermaidCliPath: '/x', watcherUrl: 'http://w' },
      onDeprecated,
    );
    expect(prepared).not.toHaveProperty('mermaidCliPath');
    expect(prepared).not.toHaveProperty('watcherUrl');
    expect(onDeprecated.mock.calls.map((c) => c[0] as string)).toEqual([
      'mermaidCliPath',
      'watcherUrl',
    ]);
    expect(onDeprecated).toHaveBeenCalledWith(
      'mermaidCliPath',
      'Mermaid is bundled with the server.',
    );
    expect(prepareConfigFile({ mermaidCliPath: '/x' })).toEqual({});
  });

  it('strips mcp.scopes alone from its block, reporting its dotted path (Decision 215)', () => {
    const onDeprecated = vi.fn();
    const raw = {
      mcp: { maxTextBytes: 5, scopes: { deny: ['/j/**'] } },
      scopes: { ops: { allow: ['/j/**'] } },
    };
    expect(prepareConfigFile(raw, onDeprecated)).toEqual({
      mcp: { maxTextBytes: 5 },
      scopes: { ops: { allow: ['/j/**'] } },
    });
    expect(onDeprecated.mock.calls).toEqual([
      [
        'mcp.scopes',
        expect.stringContaining('no longer limits what MCP reaches'),
      ],
    ]);
    // The raw object, which a config apply writes back, keeps it.
    expect(raw.mcp).toHaveProperty('scopes');
  });
});

describe('jeevesConfigFileSchema (#294)', () => {
  it('accepts a ${VAR} in a constrained field, which the bare schema refuses', () => {
    expect(jeevesConfigSchema.safeParse(file()).success).toBe(false);
    const parsed = jeevesConfigFileSchema.parse(file()) as {
      publicUrl: string;
    };
    expect(parsed.publicUrl).toBe('https://docs.example.com');
  });

  it('accepts a deprecated key, as startup does', () => {
    expect(
      jeevesConfigFileSchema.safeParse({ ...file(), mermaidCliPath: '/x' })
        .success,
    ).toBe(true);
  });

  it('accepts any mcp.scopes, a scope name that is not defined included', () => {
    expect(
      jeevesConfigFileSchema.safeParse({ ...file(), mcp: { scopes: 'gone' } })
        .success,
    ).toBe(true);
  });

  it('still refuses what startup refuses', () => {
    vi.stubEnv('WIRE_PUBLIC_URL', 'not a url');
    expect(jeevesConfigFileSchema.safeParse(file()).success).toBe(false);
    expect(jeevesConfigFileSchema.safeParse(null).success).toBe(false);
    expect(jeevesConfigFileSchema.safeParse([]).success).toBe(false);
  });

  it('reports an unset ${VAR} as an invalid value, never throwing', () => {
    vi.stubEnv('WIRE_PUBLIC_URL', undefined);
    const result = jeevesConfigFileSchema.safeParse(file());
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path.join('.'))).toEqual([
      'publicUrl',
    ]);
  });
});
