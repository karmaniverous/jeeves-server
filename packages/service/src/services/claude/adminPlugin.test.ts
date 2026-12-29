import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it } from 'vitest';

import type { RuntimeConfig } from '../../config/types.js';
import { makeRuntimeConfig } from '../../testing/authFixture.js';
import {
  startToolsOffer,
  writeToolsPackage,
} from '../../testing/toolsPackage.js';
import { claudeAdminDirOf } from './buildKinds.js';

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
  makeRuntimeConfig({
    overrides: {
      eventQueuePath: path.join(dir, 'queue.jsonl'),
      publicUrl: 'https://jeeves.example.com/',
      branding: { name: 'Jeeves', emoji: '' },
      roots: { j: dir },
      ...over,
    },
  });

const start = (config = configWith()) =>
  startToolsOffer(config, tools, () => clock);

it(
  'never serves a file outside its cache that build.json was made to name',
  {
    meta: {
      harm: 'access',
      catches:
        'A tampered cache file makes the server serve files from outside its cache.',
    },
  },
  async () => {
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
    expect(plugin.file('jeeves-tools.tgz')?.name).toBe(
      'jeeves-tools-0.13.0.tgz',
    );
    expect(plugin.file('../../secret')).toBeUndefined();
  },
);
