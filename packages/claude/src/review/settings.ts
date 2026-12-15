/**
 * The PR review hooks' one setting (Claude plugin spec Decision 72): `JEEVES_PR_REVIEW_SKILL` names the skill they enforce; unset means `jeeves-pull-requests`, empty turns the hooks off. Matches a skill by its name or the part after its last `:`. Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import type { HookEnv } from '../hooks/settings.js';

/** The skill enforced when the variable is unset. */
export const DEFAULT_REVIEW_SKILL = 'jeeves-pull-requests';

/** The variable that names the skill. */
export const REVIEW_SKILL_VARIABLE = 'JEEVES_PR_REVIEW_SKILL';

/** The variable: unset gives the default; blank turns the hooks off. */
const reviewSkillSchema = z
  .string()
  .optional()
  .transform((value) =>
    value === undefined ? DEFAULT_REVIEW_SKILL : value.trim() || null,
  );

/**
 * The skill the hooks enforce.
 *
 * @param env - The hook's environment.
 * @returns Its name, or `null` when the hooks are off.
 */
export const reviewSkill = (env: HookEnv): string | null =>
  reviewSkillSchema.parse(env[REVIEW_SKILL_VARIABLE]);

/**
 * Whether a skill, as Claude Code names it (`jeeves-skills:jeeves-pull-requests`,
 * `anthropic-skills:jeeves-pull-requests`, `jeeves-pull-requests`), is the
 * enforced one.
 *
 * @param name - The skill's name.
 * @param skill - The enforced skill.
 * @returns Whether it is, by its whole name or the part after its last `:`.
 */
export const isReviewSkill = (name: string, skill: string): boolean =>
  name === skill || name.slice(name.lastIndexOf(':') + 1) === skill;
