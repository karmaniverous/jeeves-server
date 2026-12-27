/**
 * The plugin service (spec 3.20 Design 5) with the real `generate()` and package files: the first build served (status, marketplace, zips, all against the package's contracts), a reload with the same inputs skipped, a changed input rebuilt with the previous zips served for a day then pruned, a failure keeping the last good build, a restart serving the cache, and no plugin at all when the package is refused.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import * as claudePackage from '@karmaniverous/jeeves-server-claude';
import { claudeStatusSchema as statusContract } from '@karmaniverous/jeeves-server-claude/contracts';
import { marketplaceSchema } from '@karmaniverous/jeeves-server-claude/contracts';
import {
  claudeStatus as statusFixtures,
  marketplace as marketplaceFixtures,
} from '@karmaniverous/jeeves-server-claude/contracts/fixtures';
import {
  claudeMarketplaceResponseSchema,
  claudeStatusSchema,
} from '@karmaniverous/jeeves-server-core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { RuntimeConfig } from '../../config/types.js';
import {
  forgetRecordIds,
  receivedAtFor,
  recordIdsPathOf,
} from '../recordIds.js';
import { startDigest, type StartInputs } from './buildInputs.js';
import { claudeDirOf } from './buildKinds.js';
import { PREVIOUS_BUILD_TTL_MS } from './buildStore.js';
import {
  type ClaudePlugin,
  claudePlugin,
  setClaudePlugin,
  startClaudePlugin,
} from './claudePlugin.js';
import type { Prepared } from './prepare.js';

const T0 = Date.parse('2026-12-14T06:00:00.000Z');
const DAY = PREVIOUS_BUILD_TTL_MS;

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
  ({
    eventQueuePath: queue,
    publicUrl: 'https://jeeves.example.com',
    branding: { name: 'Jeeves' },
    ...over,
  }) as RuntimeConfig;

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

/** The served zip's bytes. */
const zip = (plugin: ClaudePlugin, file: string) => {
  const at = plugin.zipPath(file);
  return at && new Uint8Array(fs.readFileSync(at));
};

/** The files of a served marketplace's zips. */
const zipFiles = (plugin: ClaudePlugin) => {
  const market = marketplaceSchema.parse(
    JSON.parse(String(plugin.marketplace())),
  );
  return market.plugins.map((p) => p.source.url.split('/').at(-1) ?? '');
};

describe('startClaudePlugin', () => {
  it('generates and serves both plugins, against the contracts', async () => {
    const plugin = await startWith();
    const status = plugin.status();
    expect(statusContract.parse(status)).toEqual(status);
    expect(claudeStatusSchema.parse(status)).toEqual(status);
    expect(status).toMatchObject({
      publicHost: 'jeeves.example.com',
      marketplaceUrl: 'https://jeeves.example.com/claude/marketplace.json',
      plugin: { name: 'jeeves-example-com' },
      skills: { name: 'jeeves-skills' },
    });
    const market = JSON.parse(String(plugin.marketplace())) as unknown;
    expect(marketplaceSchema.parse(market)).toEqual(market);
    expect(claudeMarketplaceResponseSchema.parse(market)).toEqual(market);
    const [pluginFile, skillsFile] = zipFiles(plugin);
    expect(pluginFile).toBe(
      `jeeves-example-com-${String(status?.plugin.version)}.zip`,
    );
    expect(skillsFile).toBe(
      `jeeves-skills-${String(status?.skills.version)}.zip`,
    );
    // Each zip is the one the marketplace pins, byte for byte.
    const [pluginEntry] = marketplaceSchema.parse(market).plugins;
    expect(zip(plugin, pluginFile)).toEqual(
      claudePackage.generate(
        {
          packageVersion: '0.1.0',
          packageFiles: (ready as { start: StartInputs }).start.packageFiles,
          generalSkills: (ready as { start: StartInputs }).start.generalSkills,
          publicUrl: 'https://jeeves.example.com',
          brandingName: 'Jeeves',
          description:
            "Jeeves (jeeves.example.com): the organisation's shared context. Search it before deciding; server_search_facets shows what it holds.",
        },
        { sharing: true },
      ).plugin.zip,
    );
    expect(pluginEntry.source.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(plugin.zipPath('jeeves-skills-0.0.1.zip')).toBeUndefined();
    expect(plugin.lastError()).toBeUndefined();
  });

  it('agrees with the shared fixtures on both shapes', () => {
    for (const status of Object.values(statusFixtures.valid))
      expect(claudeStatusSchema.parse(status)).toEqual(status);
    expect(
      claudeMarketplaceResponseSchema.parse(
        marketplaceFixtures.valid.marketplace,
      ),
    ).toEqual(marketplaceFixtures.valid.marketplace);
  });

  it.each([
    [true, 1],
    [false, 0],
  ])(
    'says when the range went unchecked (workspace %s)',
    async (workspace, n) => {
      await startWith(configWith(), { ...ready, workspace });
      expect(
        logged.filter((m) => m.includes('jeevesServer range is not checked')),
      ).toHaveLength(n);
    },
  );

  it('skips a reload whose inputs are unchanged', async () => {
    const plugin = await startWith();
    const before = plugin.status();
    const generated = logged.length;
    await plugin.regenerate(configWith({ port: 1 }));
    expect(plugin.status()).toEqual(before);
    expect(logged).toHaveLength(generated);
  });

  it('rebuilds on a changed input and serves the previous zips for a day', async () => {
    const plugin = await startWith();
    const [oldPlugin, oldSkills] = zipFiles(plugin);
    clock = T0 + 1000;
    await plugin.regenerate(
      configWith({ claude: { description: 'What the corpus holds.' } }),
    );
    const [newPlugin, newSkills] = zipFiles(plugin);
    // The description is in the instance plugin only.
    expect(newPlugin).not.toBe(oldPlugin);
    expect(newSkills).toBe(oldSkills);
    expect(zip(plugin, oldPlugin)).toBeDefined();
    clock = T0 + 1000 + DAY;
    expect(plugin.zipPath(oldPlugin)).toBeUndefined();
    expect(zip(plugin, newPlugin)).toBeDefined();
    // The next generation deletes it from disk.
    const folders = () => fs.readdirSync(claudeDirOf(queue)).sort();
    expect(folders()).toHaveLength(3);
    await plugin.regenerate(
      configWith({ claude: { description: 'What the corpus holds.' } }),
    );
    expect(folders()).toHaveLength(2);
  });

  it('keeps the last good build when generation fails', async () => {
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
  });

  it('reports a failed write without serving a half build', async () => {
    fs.writeFileSync(claudeDirOf(queue), 'not a folder');
    const plugin = await startWith();
    expect(plugin.status()).toBeUndefined();
    expect(plugin.lastError()?.code).toBe('WRITE_FAILED');
  });

  it('serves the cache after a restart, even when the inputs cannot be read', async () => {
    const first = await startWith();
    const status = first.status();
    const again = await startWith(configWith(), {
      module: claudePackage,
      error: 'No global @karmaniverous/jeeves',
    });
    expect(again.status()).toEqual(status);
    expect(again.lastError()).toMatchObject({
      code: 'NO_INPUTS',
      message: 'No global @karmaniverous/jeeves',
    });
  });

  it("serves the previous build's zips after a restart, within the day", async () => {
    const first = await startWith();
    const [oldPlugin] = zipFiles(first);
    const described = configWith({ claude: { description: 'Held.' } });
    await first.regenerate(described);
    const again = await startWith(described);
    expect(again.zipPath(oldPlugin)).toBeDefined();
    expect(again.status()).toEqual(first.status());
  });

  it('serves nothing when the package is refused', async () => {
    await startWith();
    const refused = await startWith(configWith(), {
      refusal: { reason: 'serverOutOfRange', message: 'out of range' },
    });
    expect(refused.status()).toBeUndefined();
    expect(refused.marketplace()).toBeUndefined();
    expect(refused.lastError()?.code).toBe('serverOutOfRange');
  });

  it('prunes record ids over a day old at start', async () => {
    receivedAtFor(queue, 'ann@example.com', 'r1', T0 - DAY);
    await startWith();
    expect(JSON.parse(fs.readFileSync(recordIdsPathOf(queue), 'utf8'))).toEqual(
      {},
    );
  });

  it('warns when the record-id prune fails, and still builds', async () => {
    receivedAtFor(queue, 'ann@example.com', 'r1', T0 - DAY);
    // Held in memory, but its file can no longer be replaced.
    fs.rmSync(recordIdsPathOf(queue));
    fs.mkdirSync(path.join(recordIdsPathOf(queue), 'blocked'), {
      recursive: true,
    });
    const plugin = await startWith();
    expect(plugin.status()).toBeDefined();
    expect(
      logged.some((m) => m.startsWith('warn Record id prune failed')),
    ).toBe(true);
  });

  it('prunes record ids even when the build prune fails', async () => {
    receivedAtFor(queue, 'ann@example.com', 'r1', T0 - DAY);
    // A file where the cache folder goes: the build prune can't list it.
    fs.writeFileSync(claudeDirOf(queue), '');
    await startWith();
    expect(
      logged.some((m) => m.startsWith('warn Claude plugin cache prune failed')),
    ).toBe(true);
    expect(JSON.parse(fs.readFileSync(recordIdsPathOf(queue), 'utf8'))).toEqual(
      {},
    );
  });

  it('is held for the routes once set', async () => {
    const plugin = await startWith();
    setClaudePlugin(plugin);
    expect(claudePlugin()).toBe(plugin);
  });
});
