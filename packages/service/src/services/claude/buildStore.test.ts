import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  ADMIN_BUILD,
  INSTANCE_BUILD,
  type InstanceBuild,
} from './buildKinds.js';

const T0 = Date.parse('2026-12-14T06:00:00.000Z');
/** Digests, as hex SHA-256. */
const [D1] = ['1', '2', '3'].map((d) => d.repeat(64));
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
  it.each(['../../secret', '/etc/passwd', 'a/b.zip', String.raw`..\b`, '..'])(
    'counts no build whose build.json names the file %s',
    {
      meta: {
        harm: 'access',
        catches:
          'A tampered cache file makes the server serve files from outside its cache.',
      },
    },
    (file) => {
      const admin = {
        digest: D1,
        generatedAt: 'x',
        publicUrl: 'https://x',
        plugin: { ...buildOf(D1).plugin },
        tools: { file: 't.tgz', version: '1' },
      };
      expect(ADMIN_BUILD.schema.safeParse(admin).success).toBe(true);
      admin.tools.file = file;
      expect(ADMIN_BUILD.schema.safeParse(admin).success).toBe(false);
      const instance = buildOf(D1);
      instance.skills.file = file;
      expect(INSTANCE_BUILD.schema.safeParse(instance).success).toBe(false);
    },
  );
});
