import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';

import { claudeStatusSchema } from '../contracts/claudeStatus.js';
import { claudeStatus } from '../contracts/fixtures/index.js';
import {
  packageFiles,
  sampleAdminInputs,
  sampleInputs,
} from '../test/sample.js';
import { toolsFiles, toolsManifestFile } from '../test/tools.js';
import { pluginVersion, sha256 } from './archive.js';
import { MAX_UPLOAD_FILES } from './archive.js';
import { GenerateError } from './errors.js';
import { generate } from './generate.js';
import { generateAdmin } from './generateAdmin.js';
import { packTgz } from './tgz.js';
import { type FileTree, jsonFile, text, utf8 } from './tree.js';

const result = generateAdmin(sampleAdminInputs);
const files: FileTree = unzipSync(result.plugin.zip);
const json = (path: string): Record<string, unknown> =>
  JSON.parse(text(files[path])) as Record<string, unknown>;

/** jeeves-tools' files with another `package.json`. */
const toolsWith = (changes: object): FileTree => ({
  ...toolsFiles,
  'package.json': utf8(JSON.stringify({ ...toolsManifestFile, ...changes })),
});

/** The refusal of changed inputs. */
const refusal = (changes: object): GenerateError => {
  try {
    generateAdmin({ ...sampleAdminInputs, ...changes });
  } catch (error) {
    if (error instanceof GenerateError) return error;
    throw error;
  }
  throw new Error('nothing was refused');
};

describe('generateAdmin', () => {
  it('writes jeeves-admin (golden)', () => {
    expect({
      name: result.plugin.name,
      version: result.plugin.version,
      paths: Object.keys(files),
      manifest: json('.claude-plugin/plugin.json'),
      instance: json('hooks/instance.json'),
      tools: { ...result.tools, tgz: sha256(result.tools.tgz) },
    }).toMatchSnapshot();
  });

  it('gives the same bytes for the same inputs, whatever their order', () => {
    const reverse = (tree: FileTree): FileTree =>
      Object.fromEntries(Object.entries(tree).reverse());
    const again = generateAdmin({
      ...sampleAdminInputs,
      packageFiles: reverse(packageFiles),
      toolsFiles: reverse(toolsFiles),
    });
    expect(again.plugin.zip).toEqual(result.plugin.zip);
    expect(again.tools.tgz).toEqual(result.tools.tgz);
  });

  it('carries the very package file it returns, of every file given', () => {
    expect(files[`tools/${result.tools.file}`]).toEqual(result.tools.tgz);
    expect(result.tools.tgz).toEqual(packTgz(toolsFiles));
  });

  it("carries every folder of jeeves-tools' dist/skills, unchanged", () => {
    const more = generateAdmin({
      ...sampleAdminInputs,
      toolsFiles: {
        ...toolsFiles,
        'dist/skills/jeeves-new/SKILL.md': utf8('new'),
        'dist/skills/index.json': utf8('{}'),
      },
    });
    const skills = Object.entries(unzipSync(more.plugin.zip)).filter(([path]) =>
      path.startsWith('skills/'),
    );
    expect(skills.map(([path]) => path)).toEqual([
      'skills/jeeves-admin/SKILL.md',
      'skills/jeeves-admin/hand-upgrade.md',
      'skills/jeeves-instance-destroy/SKILL.md',
      'skills/jeeves-new/SKILL.md',
    ]);
    expect(files['skills/jeeves-admin/SKILL.md']).toEqual(
      toolsFiles['dist/skills/jeeves-admin/SKILL.md'],
    );
  });

  it("is versioned by jeeves-tools' version and its own content", () => {
    const manifest = json('.claude-plugin/plugin.json');
    expect(manifest.version).toBe(result.plugin.version);
    delete manifest.version;
    expect(result.plugin.version).toBe(
      pluginVersion('0.13.0', {
        ...files,
        '.claude-plugin/plugin.json': jsonFile(manifest),
      }),
    );
    const changed = generateAdmin({
      ...sampleAdminInputs,
      toolsFiles: { ...toolsFiles, 'dist/other.js': utf8('x') },
    });
    expect(changed.plugin.version).toMatch(/^0\.13\.0\+[0-9a-f]{8}$/);
    expect(changed.plugin.version).not.toBe(result.plugin.version);
  });

  it('leaves policyVersion out where jeeves-tools says none', () => {
    const without = generateAdmin({
      ...sampleAdminInputs,
      toolsFiles: toolsWith({ policyVersion: undefined }),
    });
    expect(without.tools).not.toHaveProperty('policyVersion');
    const instance = JSON.parse(
      text(unzipSync(without.plugin.zip)['hooks/instance.json']),
    ) as { tools: object };
    expect(instance.tools).toEqual({
      version: '0.13.0',
      file: 'jeeves-tools-0.13.0.tgz',
    });
  });

  it('agrees with the status object the server builds from it', () => {
    const { tgz: _tgz, file: _file, ...tools } = result.tools;
    const { name, version } = result.plugin;
    const status = {
      ...claudeStatus.valid.status,
      admin: { name, version, tools },
    };
    expect(claudeStatusSchema.safeParse(status).error).toBeUndefined();
  });

  it("changes nothing in the instance's own two plugins", () => {
    const without = Object.fromEntries(
      Object.entries(packageFiles).filter(
        ([path]) => !path.startsWith('plugin/jeeves-admin/'),
      ),
    );
    const before = generate({ ...sampleInputs, packageFiles: without });
    const after = generate(sampleInputs);
    expect(after.plugin.zip).toEqual(before.plugin.zip);
    expect(after.skills.zip).toEqual(before.skills.zip);
  });
});

describe('generateAdmin refuses', () => {
  const noSkills = Object.fromEntries(
    Object.entries(toolsFiles).filter(([path]) => !path.endsWith('SKILL.md')),
  );

  const manySkillFiles = Object.fromEntries(
    Array.from({ length: MAX_UPLOAD_FILES }, (_, at) => [
      `dist/skills/jeeves-many/${String(at)}.md`,
      utf8(''),
    ]),
  );

  it.each([
    ['no publicUrl', { publicUrl: undefined }, 'NO_PUBLIC_URL', /publicUrl/],
    ['an unknown input', { extra: 1 }, 'INVALID_INPUTS', /extra/],
    ['an empty folder', { toolsFiles: {} }, 'INVALID_TOOLS', /doesn't hold/],
    [
      'another package',
      { toolsFiles: toolsWith({ name: 'other' }) },
      'INVALID_TOOLS',
      /doesn't hold/,
    ],
    [
      'a package.json that is no JSON',
      { toolsFiles: { ...toolsFiles, 'package.json': utf8('{') } },
      'INVALID_TOOLS',
      /can't be read/,
    ],
    [
      'a version that is none',
      { toolsFiles: toolsWith({ version: '../1' }) },
      'INVALID_TOOLS',
      /isn't a version/,
    ],
    [
      '0.12.0, before the skills it carries',
      { toolsFiles: toolsWith({ version: '0.12.0' }) },
      'TOOLS_OUT_OF_RANGE',
      /0\.12\.0 is outside .*>=0\.13\.0-0/,
    ],
    ['no skills', { toolsFiles: noSkills }, 'INVALID_TOOLS', /no skills/],
    [
      'a plugin package without a jeevesTools range',
      { packageFiles: { ...packageFiles, 'package.json': utf8('{}') } },
      'MISSING_PACKAGE_FILE',
      /jeevesTools/,
    ],
    [
      'an empty jeevesTools range',
      {
        packageFiles: {
          ...packageFiles,
          'package.json': utf8('{"jeevesTools":""}'),
        },
      },
      'MISSING_PACKAGE_FILE',
      /jeevesTools/,
    ],
    [
      "more files than claude.ai's upload takes",
      { toolsFiles: { ...toolsFiles, ...manySkillFiles } },
      'OVER_LIMITS',
      /files/,
    ],
  ])('%s', (_case, changes, code, message) => {
    const error = refusal(changes);
    expect(error.code).toBe(code);
    expect(error.message).toMatch(message);
  });

  it('accepts a pre-release of the first supported version', () => {
    const { tools } = generateAdmin({
      ...sampleAdminInputs,
      toolsFiles: toolsWith({ version: '0.13.0-0' }),
    });
    expect(tools.file).toBe('jeeves-tools-0.13.0-0.tgz');
  });
});
