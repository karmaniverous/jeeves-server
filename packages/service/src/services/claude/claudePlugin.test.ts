import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import * as claudePackage from '@karmaniverous/jeeves-server-claude';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { RuntimeConfig } from '../../config/types.js';
import { makeRuntimeConfig } from '../../testing/authFixture.js';
import { forgetRecordIds } from '../recordIds.js';
import { startDigest, type StartInputs } from './buildInputs.js';
import {
  type ClaudePlugin,
  setClaudePlugin,
  startClaudePlugin,
} from './claudePlugin.js';
import type { Prepared } from './prepare.js';

const T0 = Date.parse('2026-12-14T06:00:00.000Z');

/** The real package files and a one-skill general tree. */
const start = async (): Promise<StartInputs> => {
  const inputs = {
    packageVersion: '0.1.0',
    packageFiles: await claudePackage.readPackageFiles(),
    generalSkills: {
      'jeeves-sample/SKILL.md': new TextEncoder().encode(
        '---\nname: jeeves-sample\ndescription: A sample general skill.\n---\n\nSample.\n',
      ),
    },
  };
  return { ...inputs, digest: startDigest(inputs) };
};

let dir: string;
let queue: string;
let clock: number;
const logged: string[] = [];
const logger = {
  info: (m: string) => logged.push(`info ${m}`),
  warn: (m: string) => logged.push(`warn ${m}`),
};

/** A config with these Claude settings. */
const configWith = (over: Partial<RuntimeConfig> = {}): RuntimeConfig =>
  makeRuntimeConfig({
    overrides: {
      eventQueuePath: queue,
      publicUrl: 'https://jeeves.example.com',
      branding: { name: 'Jeeves', emoji: '' },
      ...over,
    },
  });

let ready: Prepared;
const startWith = (
  config: RuntimeConfig = configWith(),
  prepared: Prepared = ready,
): Promise<ClaudePlugin> =>
  startClaudePlugin({ config, prepared, logger, now: () => clock });

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-plugin-'));
  queue = path.join(dir, 'event-queue.jsonl');
  clock = T0;
  logged.length = 0;
  forgetRecordIds();
  ready = { module: claudePackage, start: await start(), workspace: false };
});
afterEach(() => {
  setClaudePlugin(undefined);
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('startClaudePlugin', () => {
  it(
    'keeps the last good build when generation fails',
    {
      meta: {
        harm: 'outage',
        catches: 'One failed build leaves everybody without the plugin.',
      },
    },
    async () => {
      const plugin = await startWith();
      const before = plugin.status();
      await plugin.regenerate(configWith({ publicUrl: undefined }));
      expect(plugin.status()).toEqual(before);
      expect(plugin.lastError()).toMatchObject({
        code: 'NO_PUBLIC_URL',
        at: new Date(T0).toISOString(),
      });
      // A good build clears it.
      await plugin.regenerate(configWith());
      expect(plugin.lastError()).toBeUndefined();
    },
  );
});
