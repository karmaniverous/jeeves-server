import { describe, expect, it } from 'vitest';

import { templateFiles } from '../test/templateFiles.js';
import { ADMIN_TEMPLATES } from './text.js';

describe('the templates', () => {
  it('are the files of content/admin/ by name, none of them empty', async () => {
    expect(ADMIN_TEMPLATES).toEqual(await templateFiles('admin'));
    for (const text of Object.values(ADMIN_TEMPLATES))
      expect(text.trim()).not.toBe('');
  });
});
