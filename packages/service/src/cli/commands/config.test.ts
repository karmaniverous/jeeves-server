import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const execFileAsync = promisify(execFile);

/** Package root; tsx picks up its tsconfig paths (core → packages/core/src). */
const PACKAGE_ROOT = path.resolve(import.meta.dirname, '../../..');

/** CLI entry in source: tests exercise src, never build output (dist/). */
const CLI_PATH = path.join(PACKAGE_ROOT, 'src', 'cli', 'index.ts');

const VALID_CONFIG = {
  port: 8765,
  chromePath: '/usr/bin/chromium',
  auth: { modes: ['keys'] },
  keys: {
    primary: 'a'.repeat(64),
    _internal: 'b'.repeat(64),
  },
  events: {},
};

function writeConfig(dir: string, config: unknown): string {
  // Write to the new convention path: {dir}/jeeves-server/config.json
  const configDir = path.join(dir, 'jeeves-server');
  fs.mkdirSync(configDir, { recursive: true });
  const filePath = path.join(configDir, 'config.json');
  fs.writeFileSync(filePath, JSON.stringify(config));
  return filePath;
}

async function runCli(
  args: string[],
): Promise<{ stdout: string; stderr: string }> {
  return execFileAsync(
    process.execPath,
    ['--import', 'tsx', CLI_PATH, ...args],
    {
      cwd: PACKAGE_ROOT,
      timeout: 30_000,
    },
  );
}

describe('jeeves-server config validate', { timeout: 60_000 }, () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-cli-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('validates a valid config and prints success', async () => {
    const configPath = writeConfig(tmpDir, VALID_CONFIG);
    const { stdout, stderr } = await runCli([
      'config',
      'validate',
      '-c',
      configPath,
    ]);
    expect(stdout).toContain('Config is valid');
    expect(stderr).not.toContain('Warning:');
  });

  it.each([
    ['a valid config', VALID_CONFIG, true],
    ['an invalid one', { port: 1234 }, false],
  ])('warns of a deprecated setting in %s', async (_name, base, valid) => {
    const configPath = writeConfig(tmpDir, {
      ...base,
      mcp: { scopes: { deny: ['/j/private/**'] } },
    });
    const { stdout, stderr } = await runCli([
      'config',
      'validate',
      '-c',
      configPath,
    ]).catch((error: unknown) => error as { stdout: string; stderr: string });
    expect(stdout.includes('Config is valid')).toBe(valid);
    expect(stderr).toContain(
      'Warning: Deprecated config property "mcp.scopes" ignored.',
    );
    expect(stderr).toContain(`Remove "mcp.scopes" from ${configPath}`);
  });

  it('exits with error for invalid config', async () => {
    const configPath = writeConfig(tmpDir, { port: 1234 });
    await expect(
      runCli(['config', 'validate', '-c', configPath]),
    ).rejects.toMatchObject({
      code: 1,
    });
  });
});

describe(
  'jeeves-server config (through the catalog client)',
  { timeout: 60_000 },
  () => {
    it("prints jeeves' unreachable-service line when nothing answers", async () => {
      // Port 9 is fetch-blocked: the request fails at once.
      await expect(
        runCli(['config', '--port', '9', '--key', 'k']),
      ).rejects.toMatchObject({
        code: 1,
        stderr: expect.stringMatching(
          /^Config query failed: config request failed: /,
        ) as string,
      });
    });
  },
);
