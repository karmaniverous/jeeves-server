import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';

import { claudeStatusSchema } from '../contracts/claudeStatus.js';
import { OUTBOX } from '../hooks/transcripts/ownLog.js';
import { hooksFileSchema } from '../test/hooksFile.js';
import { generalSkills, packageFiles, sampleInputs } from '../test/sample.js';
import { pluginVersion, sha256 } from './archive.js';
import type { GeneratedPlugin } from './build.js';
import { GenerateError } from './errors.js';
import { generate } from './generate.js';
import { type FileTree, jsonFile, text, utf8 } from './tree.js';

/** A plugin's files, unzipped. */
const files = (plugin: GeneratedPlugin): FileTree => unzipSync(plugin.zip);

/** A JSON file of a plugin. */
const json = (plugin: GeneratedPlugin, path: string): unknown =>
  JSON.parse(text(files(plugin)[path]));

/** The refusal's code, or `undefined` when nothing is thrown. */
const refusal = (run: () => unknown): string | undefined => {
  try {
    run();
  } catch (error) {
    if (error instanceof GenerateError) return error.code;
    throw error;
  }
  return undefined;
};

describe('generate', () => {
  const result = generate(sampleInputs);

  it('writes the instance plugin (golden)', () => {
    expect({
      name: result.plugin.name,
      version: result.plugin.version,
      paths: Object.keys(files(result.plugin)),
      manifest: json(result.plugin, '.claude-plugin/plugin.json'),
      mcp: json(result.plugin, '.mcp.json'),
      instance: json(result.plugin, 'hooks/instance.json'),
    }).toMatchSnapshot();
  });

  it('tells the hooks of server_sharing only when the server has it', () => {
    const sharing = generate(sampleInputs, { sharing: true });
    const instance = json(result.plugin, 'hooks/instance.json') as object;
    expect(instance).not.toHaveProperty('sharing');
    expect(json(sharing.plugin, 'hooks/instance.json')).toEqual({
      ...instance,
      sharing: true,
    });
    expect(sharing.skills.zip).toEqual(result.skills.zip);
  });

  it("has the plugin's own connector take the files of a main chat, and no others", () => {
    const { hooks } = hooksFileSchema.parse(
      json(result.plugin, 'hooks/hooks.json'),
    );
    const [send, note] = hooks.PostToolUse.flatMap((group) =>
      group.matcher === '^Read$' ? group.hooks : [],
    );
    expect(send).toMatchObject({
      type: 'mcp_tool',
      if: `Read(/${OUTBOX}/${result.plugin.name}/**)`,
      server: result.plugin.name,
      tool: 'server_transcript',
      input: { batch: '${tool_response.file.content}' },
      // Else Claude would not hear that it failed.
      onFailure: 'block',
    });
    expect(note).toMatchObject({ type: 'command', if: send.if });
  });

  it('writes jeeves-skills (golden)', () => {
    expect({
      name: result.skills.name,
      version: result.skills.version,
      paths: Object.keys(files(result.skills)),
      manifest: json(result.skills, '.claude-plugin/plugin.json'),
    }).toMatchSnapshot();
  });

  it('gives the same bytes for the same inputs, whatever their order', () => {
    const reversed = Object.fromEntries(Object.entries(packageFiles).reverse());
    const again = generate({ ...sampleInputs, packageFiles: reversed });
    expect(again.plugin.zip).toEqual(result.plugin.zip);
    expect(again.skills.zip).toEqual(result.skills.zip);
  });

  it('pins each zip by its sha256', () => {
    expect(result.plugin.sha256).toBe(sha256(result.plugin.zip));
    expect(result.skills.sha256).toBe(sha256(result.skills.zip));
  });

  it('versions each plugin by its files, the manifest without version', () => {
    for (const generated of [result.plugin, result.skills]) {
      const tree = { ...files(generated) };
      const manifest = json(generated, '.claude-plugin/plugin.json') as Record<
        string,
        unknown
      >;
      delete manifest.version;
      tree['.claude-plugin/plugin.json'] = jsonFile(manifest);
      expect(generated.version).toBe(pluginVersion('0.1.0', tree));
    }
  });

  it('writes the version into the manifest, from the tree without it', () => {
    expect(result.plugin.version).toMatch(/^0\.1\.0\+[0-9a-f]{8}$/);
    expect(json(result.plugin, '.claude-plugin/plugin.json')).toMatchObject({
      version: result.plugin.version,
    });
  });

  it('gives a new version for any change of what it serves', () => {
    const changed = generate({ ...sampleInputs, description: 'Other.' });
    expect(changed.plugin.version).not.toBe(result.plugin.version);
    expect(changed.skills.version).toBe(result.skills.version);
    const newSkill = generate({
      ...sampleInputs,
      generalSkills: { ...generalSkills, 'jeeves-x/SKILL.md': utf8('x') },
    });
    expect(newSkill.skills.version).not.toBe(result.skills.version);
    expect(newSkill.plugin.version).toBe(result.plugin.version);
  });

  it('serves the same jeeves-skills from every instance', () => {
    const other = generate({
      ...sampleInputs,
      publicUrl: 'https://lima.example.com',
      brandingName: 'Lima',
      privacyPolicyUrl: undefined,
    });
    expect(other.plugin.name).toBe('jeeves-lima-example-com');
    expect(other.skills.zip).toEqual(result.skills.zip);
  });

  it('gives the instance plugin no skills and jeeves-skills no MCP or agents, and only the PR review hooks', () => {
    const plugin = Object.keys(files(result.plugin));
    const skills = Object.keys(files(result.skills));
    expect(plugin.filter((path) => path.startsWith('skills/'))).toEqual([]);
    expect(
      skills.filter((path) => /^(\.mcp\.json|hooks\/|agents\/)/.test(path)),
    ).toEqual(['hooks/hooks.json', 'hooks/launch.mjs', 'hooks/review.mjs']);
  });

  it('writes a privacy policy only when configured', () => {
    const without = generate({ ...sampleInputs, privacyPolicyUrl: undefined });
    expect(
      json(without.plugin, '.claude-plugin/plugin.json'),
    ).not.toHaveProperty('privacyPolicyUrl');
  });

  it('agrees with the claude status object the server builds from it', () => {
    const status = {
      publicHost: result.instance.publicHost,
      marketplaceUrl: `${result.instance.publicUrl}/claude/marketplace.json`,
      plugin: { name: result.plugin.name, version: result.plugin.version },
      skills: { name: result.skills.name, version: result.skills.version },
    };
    expect(claudeStatusSchema.safeParse(status).error).toBeUndefined();
  });
});

describe('generate refuses', () => {
  const withoutFile = (path: string): FileTree =>
    Object.fromEntries(
      Object.entries(packageFiles).filter(([key]) => key !== path),
    );

  it.each([
    ['no publicUrl', { publicUrl: undefined }, 'NO_PUBLIC_URL'],
    ['an http publicUrl', { publicUrl: 'http://a.example' }, 'NO_PUBLIC_URL'],
    [
      'a publicUrl with credentials',
      { publicUrl: 'https://user:pw@a.example' },
      'NO_PUBLIC_URL',
    ],
    ['an empty query', { publicUrl: 'https://a.example/?' }, 'NO_PUBLIC_URL'],
    ['a long description', { description: 'x'.repeat(601) }, 'INVALID_INPUTS'],
    ['no package version', { packageVersion: '' }, 'INVALID_INPUTS'],
    [
      'a duplicate skill',
      {
        generalSkills: {
          ...generalSkills,
          'jeeves-status/SKILL.md': utf8('x'),
        },
      },
      'DUPLICATE_SKILL',
    ],
    [
      'a package without its icon',
      { packageFiles: withoutFile('assets/icon.svg') },
      'MISSING_PACKAGE_FILE',
    ],
    [
      'a package without package.json',
      { packageFiles: withoutFile('package.json') },
      'MISSING_PACKAGE_FILE',
    ],
    [
      'a package.json without jeevesServer',
      { packageFiles: { ...packageFiles, 'package.json': utf8('{}') } },
      'MISSING_PACKAGE_FILE',
    ],
  ])('%s', (_case, change, code) => {
    expect(refusal(() => generate({ ...sampleInputs, ...change }))).toBe(code);
  });
});
