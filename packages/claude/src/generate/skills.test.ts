import { describe, expect, it } from 'vitest';

import { GenerateError } from './errors.js';
import { collectSkills } from './skills.js';
import { utf8 } from './tree.js';

const file = utf8('x');

describe('collectSkills', () => {
  it('writes in a skill one grouping folder down, references included', () => {
    const skills = collectSkills(
      { 'jeeves-status/SKILL.md': file },
      {
        'group/jeeves-specs/SKILL.md': file,
        'group/jeeves-specs/references/spec.md': file,
        'group/notes.md': file,
      },
    );
    expect(Object.keys(skills).sort()).toEqual([
      'skills/jeeves-specs/SKILL.md',
      'skills/jeeves-specs/references/spec.md',
      'skills/jeeves-status/SKILL.md',
    ]);
  });

  it('keeps a skill folder whole, folders inside it included', () => {
    const skills = collectSkills(
      {},
      {
        'jeeves-coding/SKILL.md': file,
        'jeeves-coding/examples/SKILL.md': file,
      },
    );
    expect(Object.keys(skills).sort()).toEqual([
      'skills/jeeves-coding/SKILL.md',
      'skills/jeeves-coding/examples/SKILL.md',
    ]);
  });

  it("looks only at the top of the package's own skills", () => {
    expect(collectSkills({ 'group/jeeves-x/SKILL.md': file }, {})).toEqual({});
  });

  it('leaves out files in no skill folder', () => {
    expect(
      collectSkills({}, { 'README.md': file, 'a/b/c/SKILL.md': file }),
    ).toEqual({});
  });

  it.each([
    [{ 'jeeves-status/SKILL.md': file }, { 'jeeves-status/SKILL.md': file }],
    [{}, { 'a/jeeves-x/SKILL.md': file, 'b/jeeves-x/SKILL.md': file }],
    [{}, { 'jeeves-x/SKILL.md': file, 'b/jeeves-x/SKILL.md': file }],
  ])('refuses two skills of one name', (own, general) => {
    expect(() => collectSkills(own, general)).toThrow(GenerateError);
    expect(() => collectSkills(own, general)).toThrow(/jeeves-(status|x)/);
  });
});
