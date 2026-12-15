import { describe, expect, it } from 'vitest';

import { isReviewSkill, reviewSkill } from './settings.js';

describe('reviewSkill', () => {
  it('defaults to jeeves-pull-requests', () => {
    expect(reviewSkill({})).toBe('jeeves-pull-requests');
  });

  it('takes the variable, trimmed', () => {
    expect(reviewSkill({ JEEVES_PR_REVIEW_SKILL: ' my-review ' })).toBe(
      'my-review',
    );
  });

  it.each(['', '  '])(
    'turns the hooks off when the variable is %j',
    (value) => {
      expect(reviewSkill({ JEEVES_PR_REVIEW_SKILL: value })).toBeNull();
    },
  );
});

describe('isReviewSkill', () => {
  it.each([
    'jeeves-pull-requests',
    'jeeves-skills:jeeves-pull-requests',
    'anthropic-skills:jeeves-pull-requests',
  ])('matches %s', (name) => {
    expect(isReviewSkill(name, 'jeeves-pull-requests')).toBe(true);
  });

  it.each([
    'jeeves-specs',
    'jeeves-skills:jeeves-pull-requests-old',
    'x:jeeves',
  ])('leaves %s', (name) => {
    expect(isReviewSkill(name, 'jeeves-pull-requests')).toBe(false);
  });

  it('matches a configured name with its plugin', () => {
    expect(isReviewSkill('p:review', 'p:review')).toBe(true);
  });
});
