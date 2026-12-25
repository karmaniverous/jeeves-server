/**
 * The `jeeves-admin` service (spec 3.22 Designs 2, 3 and 6) with the real `generateAdmin()`: what is offered, the same package file in the zip and beside it, the same bytes from the same files, the previous build for a day, and nothing offered without jeeves-tools, without a public URL or beside a root of its name; an error at start offers nothing, a later one keeps the last good build.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { claudeStatusSchema } from '@karmaniverous/jeeves-server-claude/contracts';
import { unzipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { RuntimeConfig } from '../../config/types.js';
import {
  preparedPackage,
  startToolsOffer,
  writeToolsPackage,
} from '../../testing/toolsPackage.js';
import { type AdminPlugin, startAdminPlugin } from './adminPlugin.js';
import { claudeAdminDirOf } from './buildKinds.js';
import { PREVIOUS_BUILD_TTL_MS } from './buildStore.js';
import { type PreparedTools, prepareTools } from './prepareTools.js';

let dir: string;
let tools: string;
let cache: string;
let clock: number;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'admin-plugin-'));
  tools = writeToolsPackage(path.join(dir, 'tools'));
  cache = claudeAdminDirOf(path.join(dir, 'queue.jsonl'));
  clock = Date.parse('2026-12-25T06:00:00.000Z');
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const configWith = (over: Partial<RuntimeConfig> = {}): RuntimeConfig =>
  ({
    eventQueuePath: path.join(dir, 'queue.jsonl'),
    publicUrl: 'https://jeeves.example.com/',
    branding: { name: 'Jeeves' },
    roots: { j: dir },
    ...over,
  }) as RuntimeConfig;

const start = (config = configWith()) =>
  startToolsOffer(config, tools, () => clock);

/** An offered file's bytes. */
const bytes = (plugin: AdminPlugin, name: string) => {
  const file = plugin.file(name);
  return file && new Uint8Array(fs.readFileSync(file.path));
};

/** Nothing at all is offered. */
const expectNoOffer = (plugin: AdminPlugin) => {
  expect(plugin.status()).toBeUndefined();
  expect(plugin.served()).toBeUndefined();
  expect(plugin.file('jeeves-tools.tgz')).toBeUndefined();
  expect(plugin.file('jeeves-tools-0.13.0.tgz')).toBeUndefined();
};

describe('what is offered', () => {
  it('names both versions, the policy version and both addresses', async () => {
    const plugin = await start();
    const status = plugin.status();
    expect(claudeStatusSchema.shape.admin.parse(status)).toEqual(status);
    expect(status).toEqual({
      name: 'jeeves-admin',
      version: expect.stringMatching(/^0\.13\.0\+[0-9a-f]{8}$/) as string,
      tools: { version: '0.13.0', policyVersion: 1 },
    });
    const version = encodeURIComponent(String(status?.version));
    expect(plugin.served()).toEqual({
      ...status,
      pluginUrl: `https://jeeves.example.com/jeeves-tools/jeeves-admin-${version}.zip`,
      toolsUrl:
        'https://jeeves.example.com/jeeves-tools/jeeves-tools-0.13.0.tgz',
    });
    expect(plugin.lastError()).toBeUndefined();
  });

  it('gives each file by its version and without one, and no other file of the cache', async () => {
    const plugin = await start();
    const zip = `jeeves-admin-${String(plugin.status()?.version)}.zip`;
    expect(plugin.file('jeeves-admin.zip')).toEqual(plugin.file(zip));
    expect(plugin.file('jeeves-admin.zip')?.name).toBe(zip);
    expect(plugin.file('jeeves-tools.tgz')).toEqual(
      plugin.file('jeeves-tools-0.13.0.tgz'),
    );
    const others = ['build.json', 'state.json', 'constructor', '..'];
    expect(others.filter((name) => plugin.file(name))).toEqual([]);
  });

  it('has the same package file in the zip and beside it, and builds the same bytes again', async () => {
    const plugin = await start();
    const zip = bytes(plugin, 'jeeves-admin.zip');
    const tgz = bytes(plugin, 'jeeves-tools.tgz');
    expect(unzipSync(zip!)['tools/jeeves-tools-0.13.0.tgz']).toEqual(tgz);
    fs.rmSync(cache, { recursive: true });
    const again = await start();
    expect(bytes(again, 'jeeves-admin.zip')).toEqual(zip);
    expect(bytes(again, 'jeeves-tools.tgz')).toEqual(tgz);
  });
});

describe('a new build', () => {
  it('keeps the previous one for a day, under its versioned name only', async () => {
    const first = await start();
    const old = bytes(first, 'jeeves-tools-0.13.0.tgz');
    writeToolsPackage(tools, '0.13.1');
    const plugin = await start();
    expect(plugin.file('jeeves-tools.tgz')?.name).toBe(
      'jeeves-tools-0.13.1.tgz',
    );
    clock += PREVIOUS_BUILD_TTL_MS - 1;
    expect(bytes(plugin, 'jeeves-tools-0.13.0.tgz')).toEqual(old);
    clock += 1;
    expect(plugin.file('jeeves-tools-0.13.0.tgz')).toBeUndefined();
    await plugin.regenerate(configWith());
    // The build folder and state.json.
    expect(fs.readdirSync(cache)).toHaveLength(2);
  });

  it('and one unchanged since, or a restart, leaves the previous one served', async () => {
    await start();
    writeToolsPackage(tools, '0.13.1');
    const plugin = await start();
    await plugin.regenerate(configWith());
    expect(plugin.file('jeeves-tools-0.13.0.tgz')).toBeDefined();
    const restarted = await start();
    expect(restarted.file('jeeves-tools-0.13.0.tgz')).toBeDefined();
  });

  it('whose cache can’t be tidied stops nothing', async () => {
    const plugin = await start();
    fs.rmSync(cache, { recursive: true });
    fs.writeFileSync(cache, 'not a folder');
    await expect(plugin.regenerate(configWith())).resolves.toBeUndefined();
    expect(plugin.status()).toBeDefined();
  });

  it('is made for a changed name on reload, and not for an unchanged config', async () => {
    const plugin = await start();
    const { version } = plugin.status()!;
    await plugin.regenerate(configWith({ port: 9 }));
    expect(plugin.status()?.version).toBe(version);
    await plugin.regenerate(
      configWith({ branding: { name: 'Other' } } as Partial<RuntimeConfig>),
    );
    expect(plugin.status()?.version).not.toBe(version);
  });
});

describe('nothing offered', () => {
  it('without jeeves-tools, which empties the folder and is no error', async () => {
    await start();
    expect(fs.existsSync(cache)).toBe(true);
    const plugin = await startAdminPlugin({
      config: configWith(),
      prepared: { absent: true },
      logger: { info: () => undefined, warn: () => undefined },
    });
    expectNoOffer(plugin);
    expect(plugin.lastError()).toBeUndefined();
    expect(fs.existsSync(cache)).toBe(false);
    await plugin.regenerate(configWith());
    expectNoOffer(plugin);
  });

  it('while a root has its name in any case, with an error; offered again once renamed', async () => {
    const plugin = await start(configWith({ roots: { 'Jeeves-Tools': dir } }));
    expectNoOffer(plugin);
    expect(plugin.lastError()).toMatchObject({ code: 'TOOLS_ROOT' });
    await plugin.regenerate(configWith());
    expect(plugin.status()).toBeDefined();
    expect(plugin.lastError()).toBeUndefined();
    await plugin.regenerate(configWith({ roots: { 'jeeves-tools': dir } }));
    expectNoOffer(plugin);
  });

  it('without a public URL, silently: the other plugins report that', async () => {
    const plugin = await start();
    await plugin.regenerate(configWith({ publicUrl: undefined }));
    expectNoOffer(plugin);
    expect(plugin.lastError()).toBeUndefined();
  });
});

describe('an error', () => {
  it('at start offers nothing, not even the last build', async () => {
    await start();
    writeToolsPackage(tools, '0.12.0');
    const plugin = await start();
    expectNoOffer(plugin);
    expect(plugin.lastError()).toEqual({
      code: 'TOOLS_OUT_OF_RANGE',
      message: expect.stringContaining(tools) as string,
      at: new Date(clock).toISOString(),
    });
  });

  it('found while reading jeeves-tools is reported, and offers nothing', async () => {
    await start();
    fs.rmSync(tools, { recursive: true });
    const plugin = await start();
    expectNoOffer(plugin);
    expect(plugin.lastError()).toMatchObject({ code: 'NO_INPUTS' });
  });

  it('on a later rebuild keeps the last good build', async () => {
    const config = { ...configWith(), claude: { toolsDir: tools } };
    const prepared = await prepareTools(config, await preparedPackage());
    if (!('module' in prepared)) throw new Error('not prepared');
    let broken = false;
    const failing: PreparedTools = {
      ...prepared,
      module: {
        ...prepared.module,
        generateAdmin: (inputs) => {
          if (broken) throw new Error('broken');
          return prepared.module.generateAdmin(inputs);
        },
      },
    };
    const plugin = await startAdminPlugin({
      config,
      prepared: failing,
      logger: { info: () => undefined, warn: () => undefined },
    });
    const status = plugin.status();
    broken = true;
    await plugin.regenerate(
      configWith({ branding: { name: 'Other' } } as Partial<RuntimeConfig>),
    );
    expect(plugin.status()).toEqual(status);
    expect(plugin.file('jeeves-admin.zip')).toBeDefined();
    expect(plugin.lastError()).toMatchObject({
      message: expect.stringContaining('broken') as string,
    });
  });
});

it('never serves a file outside its cache that build.json was made to name', async () => {
  await start();
  const { current } = JSON.parse(
    fs.readFileSync(path.join(cache, 'state.json'), 'utf8'),
  ) as { current: string };
  fs.writeFileSync(path.join(dir, 'secret'), 'secret');
  const record = path.join(cache, current, 'build.json');
  const build = JSON.parse(fs.readFileSync(record, 'utf8')) as {
    tools: { file: string };
  };
  build.tools.file = '../../secret';
  fs.writeFileSync(record, JSON.stringify(build));
  const plugin = await start();
  expect(plugin.file('jeeves-tools.tgz')?.name).toBe('jeeves-tools-0.13.0.tgz');
  expect(plugin.file('../../secret')).toBeUndefined();
});
