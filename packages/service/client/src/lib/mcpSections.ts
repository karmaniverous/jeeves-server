/**
 * The Connect page's sections, in page order (spec 3.20 Design 6: Claude, other MCP clients, connected apps, your transcripts, the instance, then the guide and the tools): each heading's text and the id its section carries, so the page's contents sidebar and the sections themselves can't drift apart. Pure.
 */

/** One section of the Connect page. */
interface McpSection {
  /** The section's heading. */
  text: string;
  /** The section element's id. */
  slug: string;
}

/** The Connect page's sections. */
export const MCP_SECTIONS = {
  claude: { text: 'Claude', slug: 'claude' },
  key: { text: 'Other MCP clients', slug: 'other-mcp-clients' },
  connect: { text: 'Connect your AI client', slug: 'connect-your-ai-client' },
  oauth: {
    text: 'Connect without a key',
    slug: 'connect-without-a-key',
  },
  apps: { text: 'Connected apps', slug: 'connected-apps' },
  transcripts: { text: 'Your transcripts', slug: 'your-transcripts' },
  instance: { text: 'The instance', slug: 'the-instance' },
  guide: {
    text: 'Using Jeeves from your AI client',
    slug: 'using-jeeves-from-your-ai-client',
  },
  tools: {
    text: 'The tools your client gets',
    slug: 'the-tools-your-client-gets',
  },
} as const satisfies Record<string, McpSection>;

/** The Claude section's own subsections: the ids its in-page links lead to. */
export const CLAUDE_SUBSECTIONS = {
  plugins: 'claude-plugins',
  setup: 'claude-setup',
  code: 'claude-code-marketplace',
  cloud: 'claude-cloud-environments',
  admin: 'claude-jeeves-admin',
} as const;

/** The page's own title and its id. */
export const MCP_PAGE_TITLE = { text: 'Connect', slug: 'connect' } as const;

/** The page's headings as a contents list: the title, then its sections. */
export const MCP_PAGE_HEADINGS = [
  { level: 1, ...MCP_PAGE_TITLE },
  ...Object.values(MCP_SECTIONS).map((section) => ({ level: 2, ...section })),
];
