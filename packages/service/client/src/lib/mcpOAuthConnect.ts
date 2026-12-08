/**
 * The MCP page's key-less connections (spec 3.19 §8.2; Decisions 150, 166): the apps that connect by OAuth, each person signing in to this server as themselves, with what to do in each, and Claude Code's command without a key (it runs the OAuth flow itself). Checked against each vendor's documentation on {@link MCP_OAUTH_CHECKED}. Pure.
 */
import { MCP_SERVER_NAME } from './mcpSnippets';

/** When the steps were last checked against the vendors' docs. */
export const MCP_OAUTH_CHECKED = '2026-12-08';

/** One app that connects by OAuth. */
export interface McpOAuthApp {
  /** Stable id (test name). */
  id: string;
  /** The app, as the page names it. */
  app: string;
  /** What to do there. */
  steps: string;
  /** The vendor documentation the steps were checked against. */
  docs: string;
}

/** The apps that connect by OAuth with only the `/mcp` URL. */
export const MCP_OAUTH_APPS: readonly McpOAuthApp[] = [
  {
    id: 'claude-ai',
    app: 'claude.ai (and Claude Desktop and mobile)',
    steps:
      'Add a custom connector with this URL (claude.ai/customize/connectors). On a Team or Enterprise plan an Owner adds it once for the organization; each member then connects it and signs in to this server as themselves.',
    docs: 'https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp',
  },
  {
    id: 'chatgpt',
    app: 'ChatGPT',
    steps:
      'On the web, in Plugins, choose + and Add custom MCP server, enter this URL as the server URL with OAuth as its authentication, then create and install the plugin; each person signs in to this server as themselves.',
    docs: 'https://developers.openai.com/api/docs/guides/developer-mode',
  },
];

/**
 * Claude Code's command without a key: it finds the sign-in itself, and
 * `/mcp` then opens it in the browser.
 *
 * @param url - The `/mcp` URL.
 * @returns The command.
 */
export const claudeCodeOAuthCommand = (url: string): string =>
  `claude mcp add --transport http --scope user ${MCP_SERVER_NAME} ${url}`;

/** Claude Code's documentation, the command was checked against. */
export const CLAUDE_CODE_OAUTH_DOCS = 'https://code.claude.com/docs/en/mcp';
