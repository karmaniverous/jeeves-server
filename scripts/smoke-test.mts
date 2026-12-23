/**
 * Smoke test of the built server (`npm run verify:repo`, after `npm run build`): starts it as a user does (`jeeves-server start --config`) and as an installed system service does (`start-server.js`), on a free port over a folder of its own, and checks the drives, a directory listing, a file, the web app, the sign-in page and the signed-out auth status. Exits non-zero when any check fails.
 *
 * @module
 */
import assert from 'node:assert/strict';
import { type ChildProcess, spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const SEED = 'smoke-test-seed-not-a-real-secret-000000000000000000000000000000';
const START_LIMIT_MS = 60_000;

const cli = (name: string): string =>
  fileURLToPath(
    new URL(`../packages/service/dist/src/cli/${name}`, import.meta.url),
  );

/** Each way the server is started: a script the build writes, and its arguments before `--config`. */
const starts: Record<string, string[]> = {
  'jeeves-server start': [cli('index.js'), 'start'],
  'system service': [cli('start-server.js')],
};

/** A port nothing listens on. */
const freePort = async (): Promise<number> => {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const address = probe.address();
  probe.close();
  await once(probe, 'close');
  assert(address !== null && typeof address === 'object');
  return address.port;
};

/** Wait until the server answers, or fail when it exits or takes too long. */
const ready = async (server: ChildProcess, base: string): Promise<void> => {
  const deadline = Date.now() + START_LIMIT_MS;
  while (Date.now() < deadline) {
    assert.equal(server.exitCode, null, 'the server exited');
    const up = await fetch(`${base}/api/auth/status`).then(
      () => true,
      () => false,
    );
    if (up) return;
    await sleep(250);
  }
  assert.fail(`the server did not start in ${String(START_LIMIT_MS)} ms`);
};

/** The browse path of the content folder: a configured root on Linux, under its drive letter on Windows. */
const browsePath = (content: string): string =>
  process.platform === 'win32'
    ? content
        .replace(/^([a-z]):/iu, (_, drive: string) => drive.toLowerCase())
        .replaceAll('\\', '/')
    : 'workspace';

/** What a running server must answer. */
const check = async (base: string, content: string): Promise<void> => {
  const key = createHmac('sha256', SEED)
    .update('insider')
    .digest('hex')
    .slice(0, 32);
  const get = async (path: string): Promise<string> => {
    const response = await fetch(`${base}${path}`);
    assert.equal(response.status, 200, `GET ${path}`);
    return response.text();
  };
  const folder = browsePath(content);
  const root = folder.split('/')[0];
  const drives = await get(`/api/drives?k=${key}`);
  assert.match(drives.toLowerCase(), new RegExp(`"letter":"${root}`, 'u'));
  assert.match(await get(`/api/path/${folder}?k=${key}`), /hello\.md/u);
  assert.match(
    await get(`/api/file/${folder}/hello.md?k=${key}`),
    /Smoke test/u,
  );
  const page = async (path: string) =>
    (await get(path)).includes('<div id="root">') ? 'web app' : 'other page';
  assert.equal(await page(`/browse?k=${key}`), 'web app');
  assert.match(await get('/browse'), /<title>[^<]*Sign In<\/title>/u);
  assert.match(await get('/api/auth/status'), /"authenticated":false/u);
};

const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'jeeves-smoke-')));
try {
  const content = join(dir, 'content');
  mkdirSync(content);
  writeFileSync(join(content, 'hello.md'), '# Smoke test\n');
  for (const [name, [script, ...args]] of Object.entries(starts)) {
    const port = await freePort();
    const config = join(dir, 'config.json');
    writeFileSync(
      config,
      JSON.stringify({
        port,
        chromePath: 'not-used',
        auth: { modes: ['keys'] },
        keys: { primary: SEED, _internal: `internal-${SEED}` },
        roots: { workspace: content },
        eventQueue: join(dir, 'event-queue.jsonl'),
        diagramCachePath: join(dir, 'diagrams'),
        exportCachePath: join(dir, 'exports'),
        events: {},
      }),
    );
    const server = spawn(
      process.execPath,
      [script, ...args, '--config', config],
      { cwd: dir, stdio: ['ignore', 'ignore', 'inherit'] },
    );
    const closed = once(server, 'close');
    try {
      const base = `http://127.0.0.1:${String(port)}`;
      await ready(server, base);
      await check(base, content);
      console.log(`smoke test: ${name} passed`);
    } finally {
      server.kill();
      await closed;
    }
  }
} finally {
  rmSync(dir, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 200,
  });
}
