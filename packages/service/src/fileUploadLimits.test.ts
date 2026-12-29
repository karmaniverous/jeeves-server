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

describe('a chunked fileUpload', () => {
  it(
    'stops at files.uploadMaxMb (413), writing nothing',
    {
      meta: {
        harm: 'outage',
        catches: 'An upload without a stated size fills the disk.',
      },
    },
    async () => {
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
    },
  );
});
