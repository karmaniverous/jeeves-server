/**
 * The jeeves-server guide for MCP clients (Decision 72): the text of the `guide` entry, the `server_guide` tool and the skill resource, one source with the plugin's skill. Lists the MCP tool set (`MCP_TOOL_ENTRIES`, Decisions 34, 39, 41, 43, 47, 72, 73), how to read, edit, create, organise and download files, then the shared paths, access and error sections. Pure data.
 *
 * @packageDocumentation
 */

import type { ServerEntryName } from '../catalog/serverCatalog.js';
import {
  ACCESS_SECTION,
  ERRORS_SECTION,
  PATHS_SECTION,
} from './skillSections.js';

/**
 * The catalog entries an MCP client gets as tools (next-mcp.md, Tool set),
 * in the guide's order. Tool names are `server_` plus the entry name in
 * snake case (`fileContent` is `server_file_content`).
 */
export const MCP_TOOL_ENTRIES = [
  'status',
  'authStatus',
  'guide',
  'drives',
  'browse',
  'linkInfo',
  'resolvePath',
  'fileContent',
  'fileImage',
  'downloadLink',
  'renderDiagram',
  'search',
  'searchFacets',
  'fileWrite',
  'fileCreate',
  'directoryCreate',
  'pathCopy',
  'pathMove',
  'pathRename',
  'pathDelete',
] as const satisfies readonly ServerEntryName[];

/** Title and introduction. */
const MCP_GUIDE_HEAD = `# jeeves-server for MCP clients

You are connected to a jeeves-server: a file server over the folders (roots) its owner configured, with search over the indexed files. You act as the insider whose MCP key you hold, within that insider's scopes and the server's MCP fence: the server's own config and administrative files are never reachable, even when the insider can see everything in the browser. Every change you make is live: other people see it at once, and a deleted file may not be recoverable.
`;

/** The tools. */
const MCP_TOOLS_SECTION = `## Tools

| Tool | Purpose |
| --- | --- |
| \`server_status\` | Version, uptime and health of the server |
| \`server_auth_status\` | Who the server thinks you are (the insider behind your MCP key) |
| \`server_guide\` | This guide |
| \`server_drives\` | The roots you can browse |
| \`server_browse\` | A folder's listing (sort, filter, \`limit\` and \`cursor\` for batches) or a file's metadata |
| \`server_link_info\` | Page, raw and download URLs and export formats of a path |
| \`server_resolve_path\` | Absolute filesystem path → browse path and page URL |
| \`server_file_content\` | A file's source text (never rendered), its \`links\` when it is Markdown |
| \`server_file_image\` | An image (PNG, JPEG, GIF, WebP) as an image you can see |
| \`server_download_link\` | An expiring download link for one file of any type |
| \`server_render_diagram\` | Render Mermaid or PlantUML from a file or from source, as PNG (default) or SVG |
| \`server_search\` | Semantic search over the indexed files you may read |
| \`server_search_facets\` | The facets search can filter on |
| \`server_file_write\` | Replace the whole text of an existing file, over the version you read (\`expectedSha256\`) |
| \`server_file_create\` | Create a new file, empty, with text (\`content\`) or with small base64 bytes (\`contentBase64\`, up to 1 MiB) |
| \`server_directory_create\` | Create a new folder |
| \`server_path_copy\` | Copy a file or folder into a folder |
| \`server_path_move\` | Move a file or folder into a folder (needs \`userConfirmed\`) |
| \`server_path_rename\` | Rename a file or folder (needs \`userConfirmed\`) |
| \`server_path_delete\` | Delete a file or folder (needs \`userConfirmed\`) |
`;

/** How to work with files. */
const MCP_FILES_SECTION = `## Working with files

- **Find before you browse.** \`server_search\` finds documents by meaning across everything you may read; browse when you know the folder. Name folders as browse paths, or convert a filesystem path with \`server_resolve_path\`.
- **Reading.** \`server_file_content\` returns the file's text exactly as stored, never rendered. A file that isn't text is refused with 415 \`SERVER_UNSUPPORTED_MEDIA\`: use \`server_file_image\` for an image, \`server_download_link\` for anything else. A text file over the size limit is refused with 413 \`SERVER_TOO_LARGE\`: use \`server_download_link\`.
- **Links in Markdown.** A Markdown reply lists \`links\`: each link written in the document (\`href\`, as written) that leads to a path you may read, with its browse path (\`path\`, for the tools) and its page URL (\`url\`, for people). Use them instead of resolving relative links yourself. The text itself is never rewritten, so never write those URLs back into the file.
- **Downloads.** \`server_download_link\` answers \`{ url, exp }\`: a link to one file that works anywhere (no key needed) until \`exp\` (Unix milliseconds). Fetch it yourself or give it to the user; anyone holding it can download the file until it expires.
- **Images and diagrams.** \`server_file_image\` returns the image itself. \`server_render_diagram\` renders a \`.mmd\` or \`.puml\` file or diagram source; PlantUML may include URLs and the standard library, never local files.
- **Editing without losing anyone's change.** \`server_file_write\` replaces the whole text of an existing file. Read it with \`server_file_content\`, change the text, and write all of it back with \`expectedSha256\` set to the \`sha256\` the read returned (required). If someone changed the file since you read it, nothing is written and the answer is 409 \`SERVER_CONFLICT\`: read it again, reapply your change to the new text and write with the new hash. Never write your old text back over theirs. Each write answers the new \`sha256\`, so you can write again without reading again. \`server_file_create\` never overwrites: an existing path is 409 \`SERVER_CONFLICT\`.
- **Large files.** Text over about 1 MB, or binary files over 1 MiB, don't fit in a tool call. From a command line, upload the file instead (it never overwrites): \`curl -T <file> -H "Authorization: Bearer <your MCP key>" <server>/api/upload/<browse path>\`.
- **Organising.** Copy, move, rename and delete never overwrite (409). Move, rename and delete are destructive: describe what will happen, ask the user, and only then call with \`userConfirmed: true\`. Without it nothing changes and the call fails with 428 \`SERVER_CONFIRMATION_REQUIRED\`. \`dryRun: true\` answers a preview of what would change.
- **Links for people.** Give the user page URLs (\`url\` from \`links\`, \`server_resolve_path\` or \`server_link_info\`) to see a rendered result. You can't create share links to give out, export, change settings or reach the runner.
`;

/** The jeeves-server guide for MCP clients (Markdown). */
export const SERVER_MCP_GUIDE = [
  MCP_GUIDE_HEAD,
  MCP_TOOLS_SECTION,
  MCP_FILES_SECTION,
  PATHS_SECTION,
  ACCESS_SECTION,
  ERRORS_SECTION,
].join('\n');
