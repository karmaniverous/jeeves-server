import { describe, expect, it } from 'vitest';

import { generalSkills, sampleInputs } from '../test/sample.js';
import { generate } from './generate.js';
import { utf8 } from './tree.js';

describe('generate', () => {
  const result = generate(sampleInputs);

  it(
    'gives a new version for any change of what it serves',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A changed plugin keeps its old version, so Claude never offers the update.',
      },
    },
    () => {
      const changed = generate({ ...sampleInputs, description: 'Other.' });
      expect(changed.plugin.version).not.toBe(result.plugin.version);
      expect(changed.skills.version).toBe(result.skills.version);
      const newSkill = generate({
        ...sampleInputs,
        generalSkills: { ...generalSkills, 'jeeves-x/SKILL.md': utf8('x') },
      });
      expect(newSkill.skills.version).not.toBe(result.skills.version);
      expect(newSkill.plugin.version).toBe(result.plugin.version);
    },
  );
});
