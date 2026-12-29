import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { SpaAccess } from '../auth/resolve.js';
import type { NormalizedScopes } from '../config/types.js';
import { encodeUrlPath, fsPathToUrl, getRoots } from '../util/platform.js';

const access = vi.hoisted((): { current: SpaAccess } => ({
  current: { type: 'none' },
}));
vi.mock('../auth/resolve.js', () => ({
  resolveSpaAccess: () => access.current,
}));
const config = vi.hoisted(
  (): {
    roots: Record<string, string>;
    authModes: string[];
    branding: { name: string };
  } => ({
    roots: {},
    authModes: ['keys'],
    branding: { name: 'Acme' },
  }),
);
vi.mock('../config/index.js', () => ({ getConfig: () => config }));
const renderViaWatcher = vi.hoisted(() => vi.fn());
vi.mock('../services/watcherRender.js', () => ({ renderViaWatcher }));

const { registerSpa } = await import('./spa.js');

const SHELL =
  '<!doctype html><html><head><meta charset="UTF-8" /><title>Jeeves Server</title></head><body></body></html>';

describe('SPA fallback titles', () => {
  let contentDir = '';
  let clientDir = '';
  const app = Fastify();
  const pageUrl = (file: string, query = '') =>
    '/browse' +
    encodeUrlPath(fsPathToUrl(file, getRoots(config.roots))) +
    query;
  const write = (name: string, content: string) => {
    const file = path.join(contentDir, name);
    fs.writeFileSync(file, content);
    return file;
  };
  const get = async (url: string) => {
    const res = await app.inject({ method: 'GET', url });
    return { status: res.statusCode, body: res.body };
  };

  beforeEach(async () => {
    contentDir = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-spa-')),
    );
    clientDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-client-'));
    fs.writeFileSync(path.join(clientDir, 'index.html'), SHELL);
    config.roots = { r: contentDir };
    access.current = { type: 'insider', scopes: null };
    renderViaWatcher.mockReset().mockResolvedValue({ status: 'none' });
    if (!app.hasRoute({ method: 'GET', url: '/browse/*' }))
      await registerSpa(app, clientDir);
  });

  afterEach(() => {
    vi.useRealTimers();
    fs.rmSync(contentDir, { recursive: true, force: true });
  });

  it(
    'serves the shell unchanged outside the caller’s scopes',
    {
      meta: {
        harm: 'access',
        catches:
          'The title of a document is shown to someone who may not open it.',
      },
    },
    async () => {
      const file = write('secret.md', '---\ntitle: Secret\n---\n');
      const scopes: NormalizedScopes = {
        allow: ['/nowhere/**'],
        deny: [],
        explicitAllow: [],
        explicitDeny: [],
      };
      access.current = { type: 'insider', scopes };
      const res = await get(pageUrl(file));
      expect(res.body).toBe(SHELL);
    },
  );
});
