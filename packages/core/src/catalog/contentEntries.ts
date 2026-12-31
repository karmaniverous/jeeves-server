/**
 * The content entries of the server catalog: drives, browse, file content, write, edit and mutate, raw, exports, export cache clear, link info, diagrams and public content. Content and navigation entries take the share parameters (`shareQuerySchema`) in their query. Pure.
 *
 * @packageDocumentation
 */

import { z } from 'zod';

import {
  browseListingQuerySchema,
  browseResponseSchema,
  drivesResponseSchema,
} from './browseSchemas.js';
import {
  exportCacheClearResponseSchema,
  fileContentQuerySchema,
  fileContentResponseSchema,
  fileWriteBodySchema,
  fileWriteResponseSchema,
  linkInfoResponseSchema,
} from './contentSchemas.js';
import {
  RENDER_DIAGRAM_BODY_LIMIT,
  renderDiagramBodySchema,
} from './diagramSchemas.js';
import {
  FILE_EDIT_BODY_LIMIT,
  fileEditBodySchema,
  fileEditResponseSchema,
} from './fileEditSchemas.js';
import {
  fileMutateBodySchema,
  fileMutateResponseSchema,
} from './fileMutateSchema.js';
import {
  access,
  BROWSE_PATH,
  DOWNLOADER,
  INSIDER_ONLY,
  INSIDER_OR_BEARER,
  KEY_SESSION_OR_BEARER,
  PUBLIC,
  route,
  SHARE_QUERY,
  shareQuerySchema,
  wildcardParams,
} from './route.js';

/** Bytes: the response of a binary entry. */
const bytes = z.instanceof(Uint8Array);

/** What an entry that sends a file as a download answers. */
const DOWNLOAD = {
  /** The file's bytes, not JSON. */
  response: bytes,
  /**
   * What the catalog declares, since it can't know the file. The reply itself
   * carries the real type.
   */
  contentType: 'application/octet-stream',
} as const;

/** An optional `format` query field. */
const formatQuery = (description: string) =>
  z.string().optional().describe(description);

/** The content entries. */
export const CONTENT_ENTRIES = [
  {
    ...route('drives', 'GET', '/api/drives'),
    ...SHARE_QUERY,
    /** Only the roots the caller's scopes let them into, so it can be empty. */
    response: drivesResponseSchema,
    ...access(KEY_SESSION_OR_BEARER, 'read'),
  },
  {
    ...route('browse', 'GET', '/api/path/*'),
    /** The file or directory to describe; a root's id alone lists that root. */
    params: wildcardParams('Browse path (e.g. "<drive>/path/to/dir")'),
    /**
     * The share parameters, and how to filter, sort and page a directory's
     * listing.
     */
    query: shareQuerySchema.extend(browseListingQuerySchema.shape),
    /**
     * A file's metadata or a directory's listing: `type: 'file'` tells them
     * apart.
     */
    response: browseResponseSchema,
    ...access(KEY_SESSION_OR_BEARER, 'read'),
  },
  {
    ...route('fileContent', 'GET', '/api/file/*'),
    ...BROWSE_PATH,
    /** The share parameters, and how to render, limit or search the file. */
    query: shareQuerySchema.extend(fileContentQuerySchema.shape),
    /**
     * One shape for every file type; its `type` says which fields are there.
     */
    response: fileContentResponseSchema,
    ...access(KEY_SESSION_OR_BEARER, 'read'),
  },
  {
    ...route('fileWrite', 'PUT', '/api/file/*'),
    ...BROWSE_PATH,
    ...SHARE_QUERY,
    /** The whole new text, and the version it replaces. */
    body: fileWriteBodySchema,
    /** What was written; its `sha256` is the next write's `expectedSha256`. */
    response: fileWriteResponseSchema,
    ...access(INSIDER_OR_BEARER, 'write'),
  },
  {
    ...route('fileEdit', 'POST', '/api/edit-file/*'),
    ...BROWSE_PATH,
    ...SHARE_QUERY,
    /** The edits, applied in order and all or nothing. */
    body: fileEditBodySchema,
    /** In bytes (1 MiB). It limits the edits, not the file they change. */
    bodyLimit: FILE_EDIT_BODY_LIMIT,
    /** What the edits did, and the file's new hash. */
    response: fileEditResponseSchema,
    ...access(INSIDER_OR_BEARER, 'write'),
  },
  {
    ...route('fileMutate', 'POST', '/api/file/*'),
    /** The Markdown file to change; any other type is refused. */
    params: wildcardParams('File path (must be a .md file)'),
    ...SHARE_QUERY,
    /**
     * One mutation. `FILE_MUTATION_REQUIRED_FIELDS` says which fields each
     * `action` needs.
     */
    body: fileMutateBodySchema,
    /**
     * The file's version before and after the change. Read the file again
     * for its new text.
     */
    response: fileMutateResponseSchema,
    ...access(INSIDER_ONLY, 'write'),
  },
  {
    ...route('raw', 'GET', '/api/raw/*'),
    ...BROWSE_PATH,
    /** The share parameters, and whether to force a download. */
    query: shareQuerySchema.extend({
      /**
       * `1` or `true` downloads any file. Left out, types that are safe to show
       * open in the browser and the rest download.
       */
      download: z
        .string()
        .optional()
        .describe(
          '1 (or true): send Content-Disposition: attachment for any file type.',
        ),
    }),
    ...DOWNLOAD,
    ...access(DOWNLOADER, 'read'),
  },
  {
    ...route('export', 'GET', '/api/export/*'),
    ...BROWSE_PATH,
    /** The share parameters, and the format. */
    query: shareQuerySchema.extend({
      /**
       * `pdf` when left out. `pdf` and `docx` need a Markdown document; `zip`
       * and `tar` need a directory and an insider.
       */
      format: z
        .enum(['pdf', 'docx', 'zip', 'tar'])
        .optional()
        .describe(
          'pdf (default) or docx for Markdown documents; zip or tar for directories.',
        ),
    }),
    ...DOWNLOAD,
    ...access(DOWNLOADER, 'read'),
  },
  {
    ...route('exportCacheClear', 'DELETE', '/api/export-cache/*'),
    /** The file whose cached exports and diagrams are dropped. */
    params: wildcardParams('Browse path to clear caches for'),
    ...SHARE_QUERY,
    /** How many cached files went; zeros when nothing was cached. */
    response: exportCacheClearResponseSchema,
    ...access(INSIDER_ONLY, 'write'),
  },
  {
    ...route('exportMermaid', 'GET', '/api/mermaid-export/*'),
    ...BROWSE_PATH,
    /** The share parameters, and the format. */
    query: shareQuerySchema.extend({
      /** `svg` when left out. Also `png` and `pdf`. */
      format: formatQuery(
        'svg (default), png or pdf; any other format answers 400 SERVER_EXPORT_UNSUPPORTED.',
      ),
    }),
    ...DOWNLOAD,
    ...access(DOWNLOADER, 'read'),
  },
  {
    ...route('exportPlantUml', 'GET', '/api/plantuml-export/*'),
    ...BROWSE_PATH,
    /** The share parameters, and the format. */
    query: shareQuerySchema.extend({
      /**
       * `svg` when left out. Which others work depends on the host: `linkInfo`
       * lists them.
       */
      format: formatQuery(
        'svg (default) or png; pdf and eps too with a local PlantUML jar. A format this host cannot produce answers 400 SERVER_EXPORT_UNSUPPORTED; linkInfo lists the formats it can.',
      ),
    }),
    ...DOWNLOAD,
    ...access(DOWNLOADER, 'read'),
  },
  {
    ...route('linkInfo', 'GET', '/api/link-info/*'),
    ...BROWSE_PATH,
    ...SHARE_QUERY,
    /**
     * What can be opened or exported for the path. A missing path answers
     * `exists: false`, not 404.
     */
    response: linkInfoResponseSchema,
    ...access(KEY_SESSION_OR_BEARER, 'read'),
  },
  {
    ...route('diagram', 'GET', '/api/diagram/:type/:hash'),
    /**
     * Which cached diagram, as the rendered document's own image links name it.
     */
    params: z.object({
      /** The language of its source. */
      type: z.enum(['mermaid', 'plantuml']).describe('Diagram type.'),
      /**
       * The diagram's cache key (64 hex characters), as the rendered document
       * names it, with or without `.svg`. Knowing it is what gives access, and
       * a PlantUML key can't be worked out from the source.
       */
      hash: z
        .string()
        .describe(
          "The diagram's cache key (64 hex characters), as the rendered document names it, optionally with .svg.",
        ),
    }),
    /** The SVG's bytes. */
    response: bytes,
    /** Always SVG. */
    contentType: 'image/svg+xml',
    ...access(PUBLIC, 'read'),
  },
  {
    ...route('renderDiagram', 'POST', '/api/render-diagram'),
    /** The source or the file that holds it, and the image format. */
    body: renderDiagramBodySchema,
    /**
     * In bytes: room for the largest source config can allow, escaped as JSON.
     * The configured source limit is checked after it.
     */
    bodyLimit: RENDER_DIAGRAM_BODY_LIMIT,
    /** The image's bytes. */
    response: bytes,
    // PNG (an image result over MCP) or SVG, per reply.
    /**
     * PNG or SVG as the body asked, so the catalog can only say an image. Over
     * MCP a PNG becomes an image result.
     */
    contentType: 'image/*',
    ...access(INSIDER_OR_BEARER, 'read'),
  },
  {
    ...route('publicContent', 'GET', '/api/public-content/:slug'),
    /** Which public page. */
    params: z.object({
      /**
       * `readme`, `privacy`, `terms` or `mcp-for-users`. An unknown page
       * answers 404, a name with other characters than letters, digits, `-` and
       * `_` 400.
       */
      slug: z
        .string()
        .describe('Page: readme, privacy, terms or mcp-for-users.'),
    }),
    /**
     * Shaped like `fileContent`'s answer for Markdown, so one viewer shows
     * both. It has no breadcrumbs and never says the caller is an insider.
     */
    response: fileContentResponseSchema,
    ...access(PUBLIC, 'read'),
  },
] as const;
