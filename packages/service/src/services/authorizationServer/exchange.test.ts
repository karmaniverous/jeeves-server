// @vitest-environment node
/**
 * `exchangeCode` on its own (spec 3.19 §6.5): a code for one resource presented for another is `invalid_target` and creates no grant. Only `/mcp` exists today, so the routes can't name another; this guards the resources to come. The rest of the exchange is proven through the routes (`oauth2Token.test.ts`).
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  activeFixture,
  GRANT_INSIDER,
  grantConfig,
} from '../../testing/authorizationServerFixture.js';
import { exchangeCode } from './exchange.js';
import type { ActiveAuthorizationServer } from './runtime.js';

let dir: string;
let as: ActiveAuthorizationServer;

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'exchange-'));
  as = await activeFixture(path.join(dir, 'grants'));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const VERIFIER = 'v'.repeat(43);
const CHALLENGE = '7w_YNF9DSfIdPf_pRjSq646_kPr-2-o9NAl16JGghdM';

describe('exchangeCode', () => {
  it('refuses a code for another resource with invalid_target', async () => {
    const code = as.codes.issue(
      {
        clientId: 'c',
        clientName: 'C',
        redirectUri: 'https://c.example/cb',
        codeChallenge: CHALLENGE,
        resource: 'mcp',
        permission: 'read',
        insider: GRANT_INSIDER,
        offlineAccess: false,
      },
      0,
    );
    const result = await exchangeCode(
      as,
      grantConfig(as.settings.grantDir),
      {
        code,
        redirectUri: 'https://c.example/cb',
        clientId: 'c',
        codeVerifier: VERIFIER,
        resource: 'other' as 'mcp',
      },
      0,
    );
    expect(result).toMatchObject({
      ok: false,
      error: { error: 'invalid_target' },
    });
    expect(as.store.list()).toEqual([]);
  });
});
