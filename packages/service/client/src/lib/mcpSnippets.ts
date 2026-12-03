/**
 * The MCP page's connection scenarios (next-mcp.md, MCP page; Decision 35): one versioned file of snippets, each pre-filled with the public `/mcp` URL and the caller's key, each checked against the vendor's documentation on {@link MCP_SNIPPETS_CHECKED} (doc URL per snippet). Keys go in user-level settings or an environment variable, never a project file. Pure.
 */

/** When every snippet was last checked against its vendor's docs. */
export const MCP_SNIPPETS_CHECKED = '2026-12-03';

/** The MCP protocol version the curl test speaks (stateless, no `initialize`). */
export const MCP_PROTOCOL_VERSION = '2026-07-28';

/** Server name the snippets register the endpoint under. */
export const MCP_SERVER_NAME = 'jeeves';

/** Environment variable the env-based snippets read the key from. */
export const MCP_KEY_ENV = 'JEEVES_MCP_KEY';

/** What a snippet is filled with. */
export interface McpSnippetValues {
  /** The `/mcp` URL. */
  url: string;
  /** The MCP key (or its masked form, for display). */
  key: string;
}

/** One connection scenario. */
export interface McpSnippet {
  /** Stable id (tab key, test name). */
  id: string;
  /** The client, as the page names it. */
  client: string;
  /** Where the snippet goes. */
  where: string;
  /** Highlighting hint. */
  language: 'bash' | 'json' | 'toml';
  /** The vendor documentation it was checked against. */
  docs: string;
  /** What to know before using it. */
  note?: string;
  /** The snippet text. */
  text: (values: McpSnippetValues) => string;
}

/** One JSON-RPC request of the curl test, as sent. */
export interface McpCurlRequest {
  /** Request headers (the key in `Authorization`). */
  headers: Record<string, string>;
  /** The JSON-RPC body. */
  body: Record<string, unknown>;
}

/** `_meta` every stateless (2026-07-28) request carries. */
const META = {
  'io.modelcontextprotocol/protocolVersion': MCP_PROTOCOL_VERSION,
  'io.modelcontextprotocol/clientInfo': { name: 'curl', version: '1' },
  'io.modelcontextprotocol/clientCapabilities': {},
};

/**
 * The curl test's two requests: `tools/list`, then one `tools/call`
 * (`server_auth_status`: who the key is).
 *
 * @param values - URL and key.
 * @returns The requests, in order.
 */
export function curlRequests({ key }: McpSnippetValues): McpCurlRequest[] {
  const headers = (method: string, name?: string) => ({
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    'MCP-Protocol-Version': MCP_PROTOCOL_VERSION,
    'Mcp-Method': method,
    ...(name ? { 'Mcp-Name': name } : {}),
  });
  return [
    {
      headers: headers('tools/list'),
      body: {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/list',
        params: { _meta: META },
      },
    },
    {
      headers: headers('tools/call', 'server_auth_status'),
      body: {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'server_auth_status', arguments: {}, _meta: META },
      },
    },
  ];
}

/** A curl command line for one request. */
const curlCommand = (url: string, { headers, body }: McpCurlRequest): string =>
  [
    `curl -sS ${url}`,
    ...Object.entries(headers).map(([k, v]) => `  -H "${k}: ${v}"`),
    `  -d '${JSON.stringify(body)}'`,
  ].join(' \\\n');

const json = (value: unknown): string => JSON.stringify(value, null, 2);

/** Every connection scenario, in the page's order. */
export const MCP_SNIPPETS: readonly McpSnippet[] = [
  {
    id: 'curl',
    client: 'curl (connection test)',
    where: 'A terminal (bash, zsh, Git Bash).',
    language: 'bash',
    docs: 'https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http',
    note: 'Lists the tools, then asks the server who the key belongs to. A JSON reply with your email means the key works.',
    text: (v) =>
      curlRequests(v)
        .map((r) => curlCommand(v.url, r))
        .join('\n\n'),
  },
  {
    id: 'claude-code',
    client: 'Claude Code',
    where:
      'A terminal. `--scope user` keeps the key in your own ~/.claude.json, not in the project.',
    language: 'bash',
    docs: 'https://code.claude.com/docs/en/mcp',
    note: 'Then run /mcp in Claude Code to check the connection.',
    text: ({ url, key }) =>
      `claude mcp add --transport http --scope user ${MCP_SERVER_NAME} ${url} --header "Authorization: Bearer ${key}"`,
  },
  {
    id: 'cursor',
    client: 'Cursor',
    where:
      'Your user-level ~/.cursor/mcp.json (not the project’s .cursor/mcp.json).',
    language: 'json',
    docs: 'https://cursor.com/docs/context/mcp',
    text: ({ url, key }) =>
      json({
        mcpServers: {
          [MCP_SERVER_NAME]: {
            url,
            headers: { Authorization: `Bearer ${key}` },
          },
        },
      }),
  },
  {
    id: 'vscode',
    client: 'VS Code (GitHub Copilot)',
    where:
      'Your user mcp.json (command “MCP: Open User Configuration”). VS Code asks for the key once and keeps it out of the file.',
    language: 'json',
    docs: 'https://code.visualstudio.com/docs/agents/reference/mcp-configuration',
    note: 'Paste your key when VS Code prompts for it.',
    text: ({ url }) =>
      json({
        inputs: [
          {
            type: 'promptString',
            id: 'jeeves-mcp-key',
            description: 'Jeeves MCP key',
            password: true,
          },
        ],
        servers: {
          [MCP_SERVER_NAME]: {
            type: 'http',
            url,
            headers: { Authorization: 'Bearer ${input:jeeves-mcp-key}' },
          },
        },
      }),
  },
  {
    id: 'codex',
    client: 'OpenAI Codex CLI',
    where:
      '~/.codex/config.toml. Codex reads the key from an environment variable, so it stays out of the file.',
    language: 'toml',
    docs: 'https://developers.openai.com/codex/mcp',
    note: `Set ${MCP_KEY_ENV} to your key (Copy MCP key above) in your shell profile, e.g. export ${MCP_KEY_ENV}="<your key>", then start Codex from a new shell.`,
    text: ({ url }) =>
      [
        `[mcp_servers.${MCP_SERVER_NAME}]`,
        `url = "${url}"`,
        `bearer_token_env_var = "${MCP_KEY_ENV}"`,
      ].join('\n'),
  },
  {
    id: 'gemini',
    client: 'Gemini CLI',
    where: 'Your user-level ~/.gemini/settings.json.',
    language: 'json',
    docs: 'https://geminicli.com/docs/tools/mcp-server/',
    note: 'httpUrl (not url) selects Streamable HTTP.',
    text: ({ url, key }) =>
      json({
        mcpServers: {
          [MCP_SERVER_NAME]: {
            httpUrl: url,
            headers: { Authorization: `Bearer ${key}` },
          },
        },
      }),
  },
  {
    id: 'windsurf',
    client: 'Windsurf',
    where:
      'Your user-level ~/.codeium/windsurf/mcp_config.json (Cascade → MCP servers → View raw config).',
    language: 'json',
    docs: 'https://docs.windsurf.com/windsurf/cascade/mcp',
    text: ({ url, key }) =>
      json({
        mcpServers: {
          [MCP_SERVER_NAME]: {
            serverUrl: url,
            headers: { Authorization: `Bearer ${key}` },
          },
        },
      }),
  },
  {
    id: 'claude-desktop',
    client: 'Claude Desktop (through mcp-remote)',
    where:
      'claude_desktop_config.json (Settings → Developer → Edit Config). Needs Node.js for npx.',
    language: 'json',
    docs: 'https://github.com/geelen/mcp-remote',
    note: 'The header is passed through AUTH_HEADER, with no space after “Authorization:”, because Claude Desktop on Windows does not escape spaces in args.',
    text: ({ url, key }) =>
      json({
        mcpServers: {
          [MCP_SERVER_NAME]: {
            command: 'npx',
            args: [
              '-y',
              'mcp-remote',
              url,
              '--header',
              'Authorization:${AUTH_HEADER}',
            ],
            env: { AUTH_HEADER: `Bearer ${key}` },
          },
        },
      }),
  },
];
