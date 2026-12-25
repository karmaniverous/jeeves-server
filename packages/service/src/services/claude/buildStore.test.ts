/**
 * The build cache on disk (spec 3.20 Design 5): a build counts only when whole, a bad `state.json` reads as empty, a build is written whole or kept when already there, and pruning keeps the current build and a previous one for a day only.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  ADMIN_BUILD,
  claudeAdminDirOf,
  claudeDirOf,
  INSTANCE_BUILD,
  type InstanceBuild,
  MARKETPLACE_FILE,
} from './buildKinds.js';
import {
  PREVIOUS_BUILD_TTL_MS,
  previousServed,
  pruneBuilds,
  readBuild,
  readState,
  saveState,
  writeBuild,
} from './buildStore.js';

const T0 = Date.parse('2026-12-14T06:00:00.000Z');
let dir: string;

const buildOf = (digest: string): InstanceBuild => ({
  digest,
  generatedAt: new Date(T0).toISOString(),
  publicUrl: 'https://jeeves.example.com',
  publicHost: 'jeeves.example.com',
  plugin: {
    name: 'jeeves-example-com',
    version: '0.1.0+aaaa',
    file: 'p.zip',
    sha256: 'a',
  },
  skills: {
    name: 'jeeves-skills',
    version: '0.1.0+bbbb',
    file: 's.zip',
    sha256: 'b',
  },
});
const files = { 'p.zip': 'P', 's.zip': 'S', [MARKETPLACE_FILE]: '{}' };

beforeEach(() => {
  dir = path.join(
    fs.mkdtempSync(path.join(os.tmpdir(), 'build-store-')),
    'claude',
  );
});
afterEach(() => {
  fs.rmSync(path.dirname(dir), { recursive: true, force: true });
});

describe('build store', () => {
  it('sits beside the event queue, one per queue file', () => {
    expect(claudeDirOf('/var/state/event-queue.jsonl')).toBe(
      '/var/state/event-queue.jsonl.claude',
    );
    expect(claudeDirOf('/var/state/dev-queue.jsonl')).not.toBe(
      claudeDirOf('/var/state/live-queue.jsonl'),
    );
    // jeeves-admin's is apart from the public one.
    expect(claudeAdminDirOf('/var/state/event-queue.jsonl')).toBe(
      '/var/state/event-queue.jsonl.claude-admin',
    );
  });

  it('writes a build whole, and keeps one already there', () => {
    writeBuild(dir, buildOf('d1'), files, INSTANCE_BUILD);
    expect(readBuild(dir, 'd1', INSTANCE_BUILD)).toEqual(buildOf('d1'));
    writeBuild(
      dir,
      { ...buildOf('d1'), generatedAt: 'later' },
      files,
      INSTANCE_BUILD,
    );
    expect(readBuild(dir, 'd1', INSTANCE_BUILD)?.generatedAt).toBe(
      buildOf('d1').generatedAt,
    );
    expect(fs.readdirSync(dir)).toEqual(['d1']);
  });

  it('counts a build only when whole and named as its folder', () => {
    writeBuild(dir, buildOf('d1'), files, INSTANCE_BUILD);
    fs.rmSync(path.join(dir, 'd1', 's.zip'));
    expect(readBuild(dir, 'd1', INSTANCE_BUILD)).toBeUndefined();
    writeBuild(dir, buildOf('d2'), files, INSTANCE_BUILD);
    fs.renameSync(path.join(dir, 'd2'), path.join(dir, 'd3'));
    expect(readBuild(dir, 'd3', INSTANCE_BUILD)).toBeUndefined();
    expect(readBuild(dir, 'none', INSTANCE_BUILD)).toBeUndefined();
  });

  it.each(['../../secret', '/etc/passwd', 'a/b.zip', String.raw`..\b`, '..'])(
    'counts no build whose build.json names the file %s',
    (file) => {
      const admin = {
        digest: 'd1',
        generatedAt: 'x',
        publicUrl: 'https://x',
        plugin: { ...buildOf('d1').plugin },
        tools: { file: 't.tgz', version: '1' },
      };
      expect(ADMIN_BUILD.schema.safeParse(admin).success).toBe(true);
      admin.tools.file = file;
      expect(ADMIN_BUILD.schema.safeParse(admin).success).toBe(false);
      const instance = buildOf('d1');
      instance.skills.file = file;
      expect(INSTANCE_BUILD.schema.safeParse(instance).success).toBe(false);
    },
  );

  it('reads a missing or malformed state as empty', () => {
    expect(readState(dir)).toEqual({});
    saveState(dir, { current: 'd1' });
    expect(readState(dir)).toEqual({ current: 'd1' });
    fs.writeFileSync(path.join(dir, 'state.json'), '{"current": 1}');
    expect(readState(dir)).toEqual({});
  });

  it('serves the previous build for a day after its replacement', () => {
    const state = {
      current: 'd2',
      previous: 'd1',
      replacedAt: new Date(T0).toISOString(),
    };
    expect(previousServed(state, T0 + PREVIOUS_BUILD_TTL_MS - 1)).toBe(true);
    expect(previousServed(state, T0 + PREVIOUS_BUILD_TTL_MS)).toBe(false);
    expect(previousServed({ current: 'd2' }, T0)).toBe(false);
  });

  it('prunes all but the served builds, and an expired previous one', () => {
    for (const d of ['d1', 'd2', 'd3'])
      writeBuild(dir, buildOf(d), files, INSTANCE_BUILD);
    fs.mkdirSync(path.join(dir, 'd4.tmp-1'));
    const state = {
      current: 'd3',
      previous: 'd2',
      replacedAt: new Date(T0).toISOString(),
    };
    saveState(dir, state);
    expect(pruneBuilds(dir, state, T0)).toBe(state);
    expect(fs.readdirSync(dir).sort()).toEqual(['d2', 'd3', 'state.json']);
    expect(pruneBuilds(dir, state, T0 + PREVIOUS_BUILD_TTL_MS)).toEqual({
      current: 'd3',
    });
    expect(fs.readdirSync(dir).sort()).toEqual(['d3', 'state.json']);
    expect(readState(dir)).toEqual({ current: 'd3' });
    // An empty state with nothing on disk prunes nothing.
    expect(pruneBuilds(path.join(dir, 'none'), {}, T0)).toEqual({});
  });
});
