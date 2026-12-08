/**
 * The MCP page's key-less connections (spec 3.19 §8.2; Decisions 150, 166): claude.ai and ChatGPT connectors, and Claude Code without a key, each person signing in to this server and choosing what the app may do. Works only where this server's operator turned the authorization server on.
 */
import { CodeViewer } from '@/components/CodeViewer';
import { CopyButton } from '@/components/CopyButton';
import {
  CLAUDE_CODE_OAUTH_DOCS,
  claudeCodeOAuthCommand,
  MCP_OAUTH_APPS,
  MCP_OAUTH_CHECKED,
} from '@/lib/mcpOAuthConnect';
import { MCP_SECTIONS } from '@/lib/mcpSections';

interface McpOAuthConnectProps {
  /** The `/mcp` URL (or its placeholder). */
  url: string;
}

export function McpOAuthConnect({ url }: McpOAuthConnectProps) {
  return (
    <section id={MCP_SECTIONS.oauth.slug}>
      <h2>{MCP_SECTIONS.oauth.text}</h2>
      <p>
        These apps connect with only the MCP address: you sign in to this
        server, then choose what the app may do (see files; also create and
        change them; also delete and move them). Your key isn&apos;t used, and
        you can disconnect an app below at any time. This works where the
        server&apos;s operator has turned the authorization server on; ask them
        if the app says it can&apos;t connect.
      </p>
      <div className="not-prose flex items-center gap-2 my-2">
        <code className="break-all" data-testid="mcp-oauth-url">
          {url}
        </code>
        <CopyButton text={url} label="Copy MCP URL for an app" />
      </div>
      <ul>
        {MCP_OAUTH_APPS.map((a) => (
          <li key={a.id} data-testid={`mcp-oauth-${a.id}`}>
            <strong>{a.app}</strong>: {a.steps} (
            <a href={a.docs} target="_blank" rel="noreferrer">
              how
            </a>
            )
          </li>
        ))}
      </ul>
      <p>
        <strong>Claude Code without a key</strong>, in a terminal; then run{' '}
        <code>/mcp</code> in Claude Code and authenticate in your browser:
      </p>
      <div className="not-prose my-4" data-testid="mcp-oauth-claude-code">
        <CodeViewer
          content={claudeCodeOAuthCommand(url)}
          fileName="snippet.sh"
          copyText={claudeCodeOAuthCommand(url)}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        Checked against the vendors&apos; documentation (
        <a href={CLAUDE_CODE_OAUTH_DOCS} target="_blank" rel="noreferrer">
          Claude Code
        </a>
        ) on {MCP_OAUTH_CHECKED}.
      </p>
    </section>
  );
}
