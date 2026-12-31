/**
 * What a caller may do somewhere, as a level (server spec 3.24, Designs 1 and 2): the `level` field of `drives`, `browse` and `fileContent`, and the question and answer of `authStatus`'s `check`. Pure.
 *
 * @packageDocumentation
 */

import { queryArray } from '@karmaniverous/jeeves/catalog';
import { z } from 'zod';

import { permissionSchema } from './grantSchemas.js';

/**
 * The highest level the caller has on a file or folder, or null for none: a
 * folder they may only pass through. Only sent when an entry of the caller's
 * scopes has a level; without the field, whoever may see it may change it.
 */
export const levelField = permissionSchema
  .nullable()
  .optional()
  .describe(
    'What the caller may do here: read, write or destructive (each with those before it), or null for a folder they may only pass through. Only sent when a scope of the caller has a level.',
  );

/** The most paths one `authStatus` call answers for. */
export const ACCESS_CHECK_MAX = 50;

/**
 * `authStatus`'s `check`: the paths to answer for, repeated in the query. The
 * query's schema holds it to {@link ACCESS_CHECK_MAX}, since a catalog accepts
 * no narrowed `queryArray`.
 */
export const accessCheckSchema = queryArray(z.string())
  .optional()
  .describe(
    `Paths to say your access level on, at most ${String(ACCESS_CHECK_MAX)}: files and folders, there yet or not (/<root>/<path>), or /runner and /event. The answer is in access.`,
  );

/** One answer to `check`. */
export const accessAnswerSchema = z.object({
  /** The path, as it was asked. */
  path: z.string().describe('The path, as asked.'),
  /** The highest level the caller has there; null: none. */
  level: permissionSchema
    .nullable()
    .describe(
      'The highest level allowed there: read, write (also create and change) or destructive (also delete and move); null when the path is outside your scopes, whether or not anything is there.',
    ),
});
