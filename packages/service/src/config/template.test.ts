// @vitest-environment node
/**
 * #294: the config template is a valid config file (no dangling `$schema`),
 * and the descriptor validates files as startup reads them.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { serverDescriptor } from '../descriptor.js';
import { jeevesConfigFileSchema } from './schema.js';

const templatePath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../jeeves-server.config.template.json',
);
const template = () =>
  JSON.parse(fs.readFileSync(templatePath, 'utf8')) as Record<string, unknown>;

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('the config template (#294)', () => {
  it('names no schema file that does not exist', () => {
    expect(template()).not.toHaveProperty('$schema');
  });

  it('validates once its ${VAR}s are set', () => {
    for (const name of [
      'GOOGLE_CLIENT_SECRET',
      'SESSION_SECRET',
      'KEY_PRIMARY',
      'KEY_INTERNAL',
    ])
      vi.stubEnv(name, `value-of-${name}`);
    const result = jeevesConfigFileSchema.safeParse(template());
    expect(result.error?.issues).toBeUndefined();
  });
});

describe('the service descriptor (#294)', () => {
  it('validates config files as startup reads them', () => {
    expect(serverDescriptor.configSchema).toBe(jeevesConfigFileSchema);
  });
});
