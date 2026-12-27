/**
 * What `generate()` and `generateAdmin()` take (Claude plugin spec §4.13; server spec 3.22 Design 10): the package's files, the host's general skills or jeeves-tools' files, and the instance's URL and names. Zod schemas and their parser; no I/O.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import { GenerateError } from './errors.js';

const fileTreeSchema = z.record(
  z.string().min(1),
  z.custom<Uint8Array>((value) => value instanceof Uint8Array, 'bytes'),
);

/** `generate()`'s inputs. */
export const generateInputsSchema = z.strictObject({
  /** This package's version (`package.json`'s `version`). */
  packageVersion: z.string().min(1),
  /**
   * This package's files by path inside the package: `package.json` (its
   * `jeevesServer` is the supported server range), `assets/`, `plugin/` and
   * `skills/`. `readPackageFiles()` reads them.
   */
  packageFiles: fileTreeSchema,
  /** The host's `@karmaniverous/jeeves` `skills/general/`, by path inside it. */
  generalSkills: fileTreeSchema,
  /** The instance's `publicUrl`; generation refuses without one. */
  publicUrl: z.string().optional(),
  /** `branding.name`. */
  brandingName: z.string().min(1),
  /** `claude.description`, or the server's generic line (server Decision 184). */
  description: z.string().min(1).max(600),
  /** `claude.privacyPolicyUrl`, written into the instance plugin only. */
  privacyPolicyUrl: z.url({ protocol: /^https?$/ }).optional(),
});

/** `generate()`'s inputs. */
export type GenerateInputs = z.input<typeof generateInputsSchema>;

/**
 * What the server that generates can do, for the hooks to know. A second
 * argument of its own, so that a server newer than this package can name
 * what the package doesn't know.
 */
export interface ServerFeatures {
  /** It has `server_sharing`, and takes transcripts sent with a pass. */
  sharing?: true;
}

/** `generateAdmin()`'s inputs. */
export const generateAdminInputsSchema = z.strictObject({
  /**
   * This package's files, as `generate()` takes them (`readPackageFiles()`):
   * `package.json`'s `jeevesTools` is the supported jeeves-tools range.
   */
  packageFiles: fileTreeSchema,
  /**
   * The installed `@karmaniverous/jeeves-tools`' files, by path inside the
   * package, without `node_modules`. `readToolsFiles()` reads them.
   */
  toolsFiles: fileTreeSchema,
  /** The instance's `publicUrl`; generation refuses without one. */
  publicUrl: z.string().optional(),
  /** `branding.name`. */
  brandingName: z.string().min(1),
});

/** `generateAdmin()`'s inputs. */
export type GenerateAdminInputs = z.input<typeof generateAdminInputsSchema>;

/** The instance's URL, split as the generator uses it. */
export interface InstanceUrl {
  /** The URL without a trailing slash. */
  publicUrl: string;
  /** Its host, lowercase. */
  publicHost: string;
}

/**
 * Checks a generator's inputs.
 *
 * @param schema - The inputs' schema.
 * @param inputs - What the server passed.
 * @returns The parsed inputs.
 * @throws GenerateError (`INVALID_INPUTS`) naming the problems.
 */
export const parseInputs = <T extends z.ZodType>(
  schema: T,
  inputs: z.input<T>,
): z.output<T> => {
  const parsed = schema.safeParse(inputs);
  if (parsed.success) return parsed.data;
  throw new GenerateError(
    'INVALID_INPUTS',
    `Invalid generator inputs: ${z.prettifyError(parsed.error)}`,
  );
};

/**
 * The instance's URL and host, from `publicUrl`.
 *
 * @param publicUrl - The configured `publicUrl`, if any.
 * @returns The URL without a trailing slash, and its host.
 * @throws GenerateError (`NO_PUBLIC_URL`) when it is missing, not HTTPS, or
 *   carries credentials, a query or a fragment (even an empty one).
 */
export const instanceUrl = (publicUrl: string | undefined): InstanceUrl => {
  if (!publicUrl)
    throw new GenerateError(
      'NO_PUBLIC_URL',
      'Set publicUrl: the plugin is generated only for an instance with a public URL.',
    );
  const url = URL.parse(publicUrl);
  const refuse = (reason: string): never => {
    throw new GenerateError('NO_PUBLIC_URL', `publicUrl ${reason}.`);
  };
  if (url?.protocol !== 'https:') return refuse('is not an HTTPS URL');
  if (url.username || url.password) return refuse('has credentials');
  if (/[?#]/.test(publicUrl)) return refuse('has a query or fragment');
  return {
    publicUrl: `${url.origin}${url.pathname}`.replace(/\/+$/, ''),
    publicHost: url.hostname,
  };
};
