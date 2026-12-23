// @vitest-environment node
/**
 * The SDK against the real app for the reading entries (Decisions 42, 47, 49, 63, 72, 75): an image as bytes, a download link as `{ url, exp }`, the guide as Markdown text, and `fileContent`'s opt-in fields (a refused binary as a `ServerError` 415, a too-large file as 413, a Markdown document's `links`).
 */

import { type ServerClient } from '@karmaniverous/jeeves-server-sdk';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { serverGuide } from '../../services/mcpContent.js';
import { startWireApp, type WireApp } from '../wire/wireApp.js';
import { failure, SDK_KEYS, sdkClient } from './sdkHarness.js';

/** The guide as the route serves it, its content warnings dropped. */
const mcpGuideText = () =>
  serverGuide({ info: () => undefined, warn: () => undefined });

let wire: WireApp;
let admin: ServerClient;
let root: string;

beforeAll(async () => {
  wire = await startWireApp();
  wire.reset();
  admin = sdkClient(wire.app, { key: SDK_KEYS.admin });
  root = wire.rootUrl.slice(1);
});

afterAll(async () => {
  await wire.close();
});

describe('SDK round trip: reading entries', () => {
  it('gets an image as bytes', async () => {
    const image = await admin.fileImage({ '*': `${root}/image.png` });
    expect(image).toBeInstanceOf(Uint8Array);
    expect(Buffer.from(image.subarray(0, 4)).toString('latin1')).toBe(
      '\x89PNG',
    );
  });

  it('gets a download link', async () => {
    const link = await admin.downloadLink({ '*': `${root}/report.pdf` });
    expect(link.url).toMatch(
      new RegExp(`^https://wire\\.test/api/raw/${root}/report\\.pdf\\?k=`),
    );
    expect(Number(link.exp)).toBeGreaterThan(Date.now());
  });

  it('gets the guide as Markdown text', async () => {
    await expect(admin.guide({})).resolves.toBe(await mcpGuideText());
  });

  it("takes fileContent's reading fields", async () => {
    await expect(
      failure(
        admin.fileContent({
          '*': `${root}/data.bin`,
          raw: '1',
          binary: 'refuse',
        }),
      ),
    ).resolves.toMatchObject({ status: 415, code: 'SERVER_UNSUPPORTED_MEDIA' });
    await expect(
      failure(
        admin.fileContent({ '*': `${root}/doc.md`, raw: '1', maxBytes: 1 }),
      ),
    ).resolves.toMatchObject({ status: 413, code: 'SERVER_TOO_LARGE' });
    const doc = await admin.fileContent({
      '*': `${root}/doc.md`,
      raw: '1',
      links: '1',
    });
    expect(doc.links?.map((l) => l.href)).toEqual([
      'sub%20dir/inner.md',
      'image.png',
    ]);
  });
});
