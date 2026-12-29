import { readFileSync } from 'node:fs';

import { validateSkillFrontmatter } from '@karmaniverous/jeeves';
import { describe, expect, it } from 'vitest';

const readJson = (relative: string): unknown =>
  JSON.parse(readFileSync(new URL(relative, import.meta.url), 'utf-8'));

const manifest = readJson('../openclaw.plugin.json') as {
  configSchema: {
    required?: string[];
  };
  skills: string[];
};

describe('openclaw.plugin.json', () => {
  it(
    'ships skills whose SKILL.md has name and description frontmatter',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A skill whose header cannot be read is not loaded, and nobody is told.',
      },
    },
    () => {
      expect(manifest.skills).toEqual(['dist/skills/jeeves-server']);
      const skill = readFileSync(
        new URL('../skills/jeeves-server/SKILL.md', import.meta.url),
        'utf-8',
      );

      expect(validateSkillFrontmatter(skill)).toMatchObject({
        name: 'jeeves-server',
        description: expect.stringContaining('jeeves-server') as unknown,
      });
    },
  );
});
