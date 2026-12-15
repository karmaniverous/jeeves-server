/**
 * The server's read tools by their bare names: the only MCP tools the plugin's researcher may call (Claude plugin spec §4.6, Decision 42). jeeves-server's tests check the list against its catalog's `read` kind. Pure data.
 *
 * @packageDocumentation
 */

/** The tools whose catalog kind is `read`, as `server_<snake name>`. */
export const READ_TOOLS: ReadonlySet<string> = new Set([
  'server_status',
  'server_auth_status',
  'server_guide',
  'server_drives',
  'server_browse',
  'server_link_info',
  'server_resolve_path',
  'server_file_content',
  'server_file_image',
  'server_download_link',
  'server_render_diagram',
  'server_search',
  'server_search_facets',
]);
