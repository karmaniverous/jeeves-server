/**
 * The Connect page's sections, in page order (spec 3.20 Design 6: Claude, other MCP clients, connected apps, your transcripts, the instance, then the guide and the tools), and the **Claude** section's subheadings: each heading's text and id, so the page's contents sidebar and the headings themselves can't drift apart. Pure.
 */
import type { ClaudeDashboard } from '@/lib/claudeDashboard';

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

/** A subheading of the Claude section. */
interface ClaudeSubsection extends McpSection {
  /** Its name in the contents sidebar, which cuts off long ones. */
  contents?: string;
  /** Its heading level, when it isn't 3. */
  level?: number;
}

/** The Claude section's subheadings, but for the plugins' own ({@link claudePluginsHeading}). */
export const CLAUDE_SUBSECTIONS = {
  setup: { text: 'Set up', slug: 'claude-setup' },
  owner: {
    text: 'Claude Team or Enterprise: the Owner',
    contents: 'Team Owner',
    slug: 'claude-for-an-owner',
    level: 4,
  },
  member: {
    text: 'Claude Team or Enterprise: a member',
    contents: 'Team member',
    slug: 'claude-for-a-member',
    level: 4,
  },
  withTranscripts: {
    text: 'Your own Claude plan (Pro, Max, Ultra): with transcripts',
    contents: 'Own plan, sharing',
    slug: 'claude-with-transcripts',
    level: 4,
  },
  withoutTranscripts: {
    text: 'Your own Claude plan (any, Free included): the tools and skills, no transcripts',
    contents: 'Own plan, not sharing',
    slug: 'claude-without-transcripts',
    level: 4,
  },
  code: {
    text: 'Claude Code on your computer',
    contents: 'Claude Code',
    slug: 'claude-code-marketplace',
  },
  cloud: { text: 'Cloud environments', slug: 'claude-cloud-environments' },
  admin: {
    text: 'jeeves-admin, for running instances',
    contents: 'jeeves-admin',
    slug: 'claude-jeeves-admin',
  },
} as const satisfies Record<string, ClaudeSubsection>;

/**
 * The heading of the plugins the reader can download.
 *
 * @param withAdmin - Whether `jeeves-admin` is offered to them.
 * @returns The heading.
 */
export const claudePluginsHeading = (withAdmin: boolean) => ({
  text: withAdmin ? 'The three plugins' : 'The two plugins',
  slug: 'claude-plugins',
});

/** The page's own title and its id. */
export const MCP_PAGE_TITLE = { text: 'Connect', slug: 'connect' } as const;

/**
 * The Claude section's subheadings as contents entries: the ones it shows this reader.
 *
 * @param dashboard - The dashboard reply, once loaded.
 * @returns The entries, in page order.
 */
function claudeContents(dashboard: ClaudeDashboard | null) {
  const { admin, ...setups } = CLAUDE_SUBSECTIONS;
  const shown: ClaudeSubsection[] = [
    ...(dashboard?.served
      ? [
          claudePluginsHeading(Boolean(dashboard.admin?.served)),
          ...Object.values(setups),
        ]
      : []),
    ...(dashboard?.admin ? [admin] : []),
  ];
  return shown.map(({ level = 3, text, contents = text, slug }) => ({
    level,
    text: contents,
    slug,
  }));
}

/** The sections that need the MCP key: the rest load on their own. */
const KEY_SLUGS = new Set<string>(
  (['key', 'connect', 'oauth', 'apps', 'guide', 'tools'] as const).map(
    (name) => MCP_SECTIONS[name].slug,
  ),
);

/**
 * The page's headings as a contents list: its title, then the sections shown, Claude with its subheadings.
 *
 * @param withKey - Whether the sections that need the key show.
 * @param withDashboard - Whether Claude, the transcripts and the instance show.
 * @param dashboard - The dashboard reply, once loaded.
 * @returns The entries, in page order.
 */
export const pageContents = (
  withKey: boolean,
  withDashboard: boolean,
  dashboard: ClaudeDashboard | null,
) => [
  { level: 1, ...MCP_PAGE_TITLE },
  ...Object.values(MCP_SECTIONS)
    .filter(({ slug }) => (KEY_SLUGS.has(slug) ? withKey : withDashboard))
    .flatMap((section) => [
      { level: 2, ...section },
      ...(section === MCP_SECTIONS.claude ? claudeContents(dashboard) : []),
    ]),
];
