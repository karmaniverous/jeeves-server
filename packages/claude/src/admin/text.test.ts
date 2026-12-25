import { readdir } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';

import { ADMIN_TEMPLATES } from './text.js';

describe('the templates', () => {
  it('are every file of content/admin/, none of them empty', async () => {
    const files = await readdir(
      new URL('../../content/admin/', import.meta.url),
    );
    expect(files).toHaveLength(Object.keys(ADMIN_TEMPLATES).length);
    for (const text of Object.values(ADMIN_TEMPLATES))
      expect(text.trim()).not.toBe('');
  });
});
