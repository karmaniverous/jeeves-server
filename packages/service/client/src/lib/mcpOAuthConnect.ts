/**
 * The Connect page's key-less connections (spec 3.19 §8.2; Decisions 150, 166): the apps other than Claude that connect by OAuth, each person signing in to this server as themselves, with what to do in each. Claude's apps get their connection from the plugin (spec 3.20 Design 6). Checked against each vendor's documentation on {@link MCP_OAUTH_CHECKED}. Pure.
 */
/** When the steps were last checked against the vendors' docs. */
export const MCP_OAUTH_CHECKED = '2026-12-08';

/** One app that connects by OAuth. */
export interface McpOAuthApp {
  /** Stable id (test name). */
  id: string;
  /** The app, as the page names it. */
  app: string;
  /** What to do there, in order. */
  steps: readonly string[];
  /** The vendor documentation the steps were checked against. */
  docs: string;
}

/** The apps that connect by OAuth with only the `/mcp` URL. */
export const MCP_OAUTH_APPS: readonly McpOAuthApp[] = [
  {
    id: 'chatgpt',
    app: 'ChatGPT',
    steps: [
      'In ChatGPT on the web, open Plugins, choose + and Add custom MCP server.',
      'Enter the MCP address above as the server URL, with OAuth as its authentication.',
      'Create and install the plugin. Each person signs in to this server as themselves and chooses what the app may do.',
    ],
    docs: 'https://developers.openai.com/api/docs/guides/developer-mode',
  },
];
