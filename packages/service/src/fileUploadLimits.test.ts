// @vitest-environment node
/**
 * `fileUpload`'s refusals before its body is read, through the real app over real HTTP (Decisions 46, 53): an unauthenticated upload (401, before its size is looked at) and one declaring more than `files.uploadMaxMb` (413) are answered with only the headers sent, also when the client expects `100 Continue` (Node sends it before any hook runs); a declared length of exactly the limit waits for its body; a chunked body is refused as soon as it passes the limit, writing nothing.
 */

import fs from 'node:fs';
import path from 'node:path';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { getConfig, initConfig } from './config/index.js';
import {
  ADMIN_MCP,
  startUploadHttp,
  type UploadHttp,
} from './testing/uploadHttp.js';

let u: UploadHttp;
let root: string;

beforeAll(async () => {
  u = await startUploadHttp();
  root = u.root;
});

beforeEach(() => {
  u.mcp.wire.reset();
  u.mcp.apply();
});

afterAll(async () => {
  await u.mcp.wire.close();
});

const MiB = 1024 * 1024;

/**
 * Lower `files.uploadMaxMb` in the running config (`beforeEach` restores it).
 *
 * @param mb - The new limit.
 */
function setUploadMaxMb(mb: number): void {
  const configPath = getConfig().configPath;
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8')) as {
    files?: object;
  };
  fs.writeFileSync(
    configPath,
    JSON.stringify({ ...config, files: { ...config.files, uploadMaxMb: mb } }),
  );
  initConfig(configPath);
}

describe('fileUpload before its body is read', () => {
  it('refuses an unauthenticated upload (401)', async () => {
    const res = await u.put(`/api/upload${root}/anon.bin`, {
      // Over the size limit too: the access hook answers first.
      'content-length': String(60 * MiB),
    });
    expect([res.status, res.code]).toEqual([401, 'SERVER_UNAUTHORIZED']);
  });

  it('refuses a Content-Length over files.uploadMaxMb (413)', async () => {
    expect(getConfig().files.uploadMaxMb).toBe(50);
    const res = await u.put(`/api/upload${root}/big.bin`, {
      ...ADMIN_MCP,
      'content-length': String(50 * MiB + 1),
    });
    expect([res.status, res.code]).toEqual([413, 'SERVER_TOO_LARGE']);
    expect(res.body.message).toContain('files.uploadMaxMb');
    expect(fs.existsSync(path.join(u.mcp.wire.dir, 'big.bin'))).toBe(false);
  });

  it('lets a Content-Length of exactly files.uploadMaxMb through to its body', async () => {
    // Headers only: past the hook the server waits for the body.
    const headers = { ...ADMIN_MCP, 'content-length': String(50 * MiB) };
    expect(
      await u.answerBeforeBodyEnds(
        `/api/upload${root}/edge.bin`,
        headers,
        undefined,
        300,
      ),
    ).toBeNull();
  });

  it.each([
    ['without a credential', {}, 401, 'SERVER_UNAUTHORIZED'],
    ['over files.uploadMaxMb', ADMIN_MCP, 413, 'SERVER_TOO_LARGE'],
  ])(
    'answers an upload %s that expects 100-continue without its body',
    async (_what, headers, status, code) => {
      // Node answers 100 Continue before any hook runs; the refusal follows
      // and the body is never read.
      expect(
        await u.answerBeforeBodyEnds(`/api/upload${root}/expect.bin`, {
          ...headers,
          expect: '100-continue',
          'content-length': String(60 * MiB),
        }),
      ).toEqual({ status, code, continued: true });
    },
  );

  it('refuses a replace without its precondition before the body (400)', async () => {
    expect(
      await u.answerBeforeBodyEnds(`/api/upload${root}/expect.bin?replace=1`, {
        ...ADMIN_MCP,
        expect: '100-continue',
        'content-length': '10',
      }),
    ).toEqual({ status: 400, code: 'SERVER_INVALID_REQUEST', continued: true });
  });
});

describe('a chunked fileUpload', () => {
  it('stops at files.uploadMaxMb (413), writing nothing', async () => {
    setUploadMaxMb(1);
    const half = Buffer.alloc(MiB / 2);
    expect(
      (await u.put(`/api/upload${root}/max.bin`, ADMIN_MCP, [half, half]))
        .status,
    ).toBe(200);
    // Refused as soon as the limit is passed, before the body ends.
    expect(
      await u.answerBeforeBodyEnds(
        `/api/upload${root}/over.bin`,
        ADMIN_MCP,
        Buffer.alloc(MiB + 1),
      ),
    ).toMatchObject({ status: 413, code: 'SERVER_TOO_LARGE' });
    expect(fs.existsSync(path.join(u.mcp.wire.dir, 'over.bin'))).toBe(false);
  });
});
