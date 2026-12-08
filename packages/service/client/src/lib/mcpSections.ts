/**
 * The MCP page's sections, in page order: each heading's text and the id its section carries, so the page's contents sidebar and the sections themselves can't drift apart. Pure.
 */

/** One section of the MCP page. */
interface McpSection {
  /** The section's heading. */
  text: string;
  /** The section element's id. */
  slug: string;
}

/** The MCP page's sections. */
export const MCP_SECTIONS = {
  key: { text: 'Your MCP key', slug: 'your-mcp-key' },
  connect: { text: 'Connect your AI client', slug: 'connect-your-ai-client' },
  oauth: {
    text: 'Connect without a key',
    slug: 'connect-without-a-key',
  },
  apps: { text: 'Connected apps', slug: 'connected-apps' },
  guide: {
    text: 'Using Jeeves from your AI client',
    slug: 'using-jeeves-from-your-ai-client',
  },
  tools: {
    text: 'The tools your client gets',
    slug: 'the-tools-your-client-gets',
  },
} as const satisfies Record<string, McpSection>;

/** The page's own title and its id. */
export const MCP_PAGE_TITLE = { text: 'MCP', slug: 'mcp' } as const;

/** The page's headings as a contents list: the title, then its sections. */
export const MCP_PAGE_HEADINGS = [
  { level: 1, ...MCP_PAGE_TITLE },
  ...Object.values(MCP_SECTIONS).map((section) => ({ level: 2, ...section })),
];
