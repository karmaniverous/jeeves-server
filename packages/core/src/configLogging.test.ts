import { describe, expect, it } from 'vitest';

import { loggingConfigSchema } from './configFeatureSchemas.js';

const DEFAULTS = { maxSize: '10m', frequency: 'daily', maxFiles: 14 };

const rotationOf = (rotation?: unknown) =>
  loggingConfigSchema.safeParse({ file: '/l/server.log', rotation }).data
    ?.rotation;

describe('loggingConfigSchema rotation', () => {
  it('rotates when the config says nothing, and fills in what it leaves out', () => {
    expect(rotationOf()).toEqual(DEFAULTS);
    expect(rotationOf({ maxFiles: 3 })).toEqual({ ...DEFAULTS, maxFiles: 3 });
  });

  it('can be turned off', () => {
    expect(rotationOf(false)).toBe(false);
  });

  it.each([1024, '512k', '1.5M', '2g'])('takes the size %j', (maxSize) => {
    expect(rotationOf({ maxSize })).toEqual({ ...DEFAULTS, maxSize });
  });

  it.each([
    { maxSize: 0 },
    { maxSize: '0m' },
    // pino-roll would read it as megabytes, a person as bytes.
    { maxSize: '1024' },
    { maxSize: '10 MB' },
    { frequency: 'weekly' },
    { maxFiles: 0 },
    true,
  ])('refuses %j', (rotation) => {
    expect(rotationOf(rotation)).toBeUndefined();
  });
});
