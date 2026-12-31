/**
 * The `fileMutate` reply and request body, the body being one object with an `action` enum and the union of the actions' fields, each action's required fields checked by a refinement (catalog bodies must be Zod objects). Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { okResponseSchema } from './contentSchemas.js';

/** The mutation actions. */
export const FILE_MUTATION_ACTIONS = [
  'edit-block',
  'delete-block',
  'insert-block',
  'edit-cell',
  'toggle-checkbox',
] as const;

/** A mutation action. */
type FileMutationAction = (typeof FILE_MUTATION_ACTIONS)[number];

/** Fields each action requires. */
export const FILE_MUTATION_REQUIRED_FIELDS = {
  /**
   * Replaces the lines `startLine` to `endLine`, both included, with `content`.
   */
  'edit-block': ['startLine', 'endLine', 'content'],
  /** Removes the lines `startLine` to `endLine`, both included. */
  'delete-block': ['startLine', 'endLine'],
  /** Puts `content` before or after the line `atLine`. */
  'insert-block': ['atLine', 'position', 'content'],
  /**
   * Replaces one table cell: `line` is the row's line in the file (from 1),
   * `col` its column (from 0).
   */
  'edit-cell': ['line', 'col', 'content'],
  /**
   * Sets the checkbox numbered `index` (from 0, in document order) to
   * `checked`, whatever it was.
   */
  'toggle-checkbox': ['index', 'checked'],
} as const satisfies Record<FileMutationAction, readonly string[]>;

/** A whole line number (1-based) or index. */
const whole = (description: string) =>
  z.number().int().optional().describe(description);

/** `fileMutate` body. */
export const fileMutateBodySchema = z
  .object({
    /** Mutation to perform. */
    action: z
      .enum(FILE_MUTATION_ACTIONS)
      .describe('Mutation action to perform'),
    /** First line of the block (edit-block, delete-block). */
    startLine: whole('Start line (1-based) for edit-block/delete-block'),
    /** Last line of the block (edit-block, delete-block). */
    endLine: whole('End line (1-based) for edit-block/delete-block'),
    /** New text (edit-block, insert-block, edit-cell). */
    content: z
      .string()
      .optional()
      .describe('Content for edit-block, insert-block, or edit-cell'),
    /** Target line (insert-block). */
    atLine: whole('Target line (1-based) for insert-block'),
    /** Insert before or after `atLine` (insert-block). */
    position: z
      .enum(['before', 'after'])
      .optional()
      .describe('Insert position for insert-block'),
    /** Insert context (insert-block): `table-row` adds no blank lines. */
    context: z
      .string()
      .optional()
      .describe('Optional context for insert-block (e.g. "table-row")'),
    /** Table line (edit-cell). */
    line: whole('Line number (1-based) for edit-cell'),
    /** Table column (edit-cell). */
    col: whole('Column index (0-based) for edit-cell'),
    /**
     * The addressed lines as the caller last read them (edit-block and
     * delete-block: startLine..endLine; insert-block: atLine; edit-cell:
     * line; toggle-checkbox: the line of the checkbox, ticked or not). When
     * the file no longer reads so, 409 SERVER_CONFLICT and nothing is
     * written.
     */
    expected: z
      .string()
      .optional()
      .describe(
        'Text of the addressed lines as last read (edit-block, delete-block: startLine..endLine; insert-block: atLine; edit-cell: line; toggle-checkbox: the line of the checkbox, ticked or not); if the file changed there, 409 SERVER_CONFLICT and nothing is written',
      ),
    /** Checkbox index (toggle-checkbox). */
    index: whole('Checkbox index (0-based) for toggle-checkbox'),
    /** Desired state (toggle-checkbox). */
    checked: z
      .boolean()
      .optional()
      .describe('Desired checked state for toggle-checkbox'),
  })
  .superRefine((body, ctx) => {
    for (const field of FILE_MUTATION_REQUIRED_FIELDS[body.action]) {
      if (body[field] === undefined)
        ctx.addIssue({
          code: 'custom',
          path: [field],
          message: `${body.action} requires ${field}`,
        });
    }
  });

/** A parsed `fileMutate` body. */
export type FileMutateBody = z.infer<typeof fileMutateBodySchema>;

/**
 * `fileMutate` response. Both hashes are taken under the lock the change was
 * made under, so nothing else changed the file between them.
 */
export const fileMutateResponseSchema = okResponseSchema.extend({
  /**
   * Hex SHA-256 of the file as the change found it. It isn't the one the
   * caller read when someone changed another part of the file since.
   */
  previousSha256: z.string().optional(),
  /** Hex SHA-256 of the file as the change left it. */
  sha256: z.string().optional(),
});
