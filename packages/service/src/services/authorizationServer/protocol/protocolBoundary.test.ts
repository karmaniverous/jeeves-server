// @vitest-environment node
/**
 * The protocol module's boundary (Decision 140, spec §8.2): it imports nothing
 * from the rest of the service, only Node built-ins and the libraries it is
 * built on (jeeves-server-core among them, for the shared URL parser), and its entry point exports what spec §8.2 lists.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import * as protocol from './index.js';

const here = dirname(fileURLToPath(import.meta.url));
const sources = readdirSync(here).filter(
  (name) => name.endsWith('.ts') && !name.endsWith('.test.ts'),
);
// jeeves-server-core is a library here, not the service: it holds the one
// `https` URL parser the config schema and the allow-list share.
const LIBRARIES = [
  'zod',
  'fastify',
  '@modelcontextprotocol/core',
  '@karmaniverous/jeeves-server-core',
];

/**
 * Every module specifier a source text names: `from '…'` (imports and
 * re-exports), side-effect `import '…'` and dynamic `import('…')`.
 */
const specifiersIn = (text: string): string[] =>
  [
    ...text.matchAll(
      /(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)(['"])([^'"]+)\1/g,
    ),
  ].map((match) => match[2]);

/** The specifiers that leave the module. */
const outside = (specifiers: string[]): string[] =>
  specifiers.filter((specifier) =>
    specifier.startsWith('.')
      ? dirname(resolve(here, specifier)) !== here
      : !specifier.startsWith('node:') && !LIBRARIES.includes(specifier),
  );

describe('the protocol module', () => {
  it('has sources to check', () => {
    expect(sources.length).toBeGreaterThan(10);
  });

  it.each(sources)(
    '%s imports nothing from the rest of the service',
    (file) => {
      const text = readFileSync(join(here, file), 'utf8');
      expect(outside(specifiersIn(text))).toEqual([]);
    },
  );

  it('notices an import from the rest of the service or another library', () => {
    const text = [
      "import { getConfig } from '../../config/index.js';",
      "import type {\n  Identity,\n} from '../../../auth/bearer.js';",
      "export { x } from './schemas.js';",
      "import { readFile } from 'node:fs';",
      "import { z } from 'zod';",
      "import { McpServer } from '@modelcontextprotocol/server';",
      "import '../../polyfill.js';",
      "const later = await import('../../config/load.js');",
      "export * from '../../util/all.js';",
    ].join('\n');
    expect(outside(specifiersIn(text))).toEqual([
      '../../config/index.js',
      '../../../auth/bearer.js',
      '@modelcontextprotocol/server',
      '../../polyfill.js',
      '../../config/load.js',
      '../../util/all.js',
    ]);
  });

  it('exports what spec §8.2 lists', () => {
    expect(Object.keys(protocol)).toEqual(
      expect.arrayContaining([
        'protectedResourceMetadataSchema',
        'authorizationServerMetadataSchema',
        'clientMetadataSchema',
        'tokenResponseSchema',
        'oauthErrorSchema',
        'wellKnownUrl',
        'bearerChallenge',
        'verifyPkceS256',
        'matchRedirectUri',
        'fetchClientMetadata',
        'parseAuthorizeRequest',
        'parseTokenRequest',
        'parseRevokeRequest',
        'registerOAuthMetadataRoutes',
        'oauthErrorReply',
        'tokenReply',
      ]) as unknown,
    );
  });
});
