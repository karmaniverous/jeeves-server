/**
 * The MCP page's **Claude** section (spec 3.20 Design 6; Claude plugin spec Decisions 25, 58, 60): install one `jeeves-<instance>` per instance and one `jeeves-skills` for all; the two zips for claude.ai (each person, or an organisation Owner once for everyone), the marketplace for Claude Code, the versions served, the last generation error, and the user guide. No connector to add by hand: the plugin brings it.
 */
import { CodeViewer } from '@/components/CodeViewer';
import { CopyButton } from '@/components/CopyButton';
import type { ClaudeDashboard } from '@/lib/claudeDashboard';
import {
  CLAUDE_INSTALL_CHECKED,
  CLAUDE_ORG_PLUGINS_DOCS,
  CLAUDE_USER_GUIDE,
  claudeCodeInstallCommands,
  errorHeadline,
} from '@/lib/claudeDashboard';
import { MCP_SECTIONS } from '@/lib/mcpSections';

interface ClaudeSectionProps {
  /** The dashboard reply, once loaded. */
  dashboard: ClaudeDashboard | null;
  /** Why it couldn't be loaded. */
  loadError: string | null;
}

/** What is served: the downloads, the marketplace and the versions. */
function Served({
  served,
}: {
  served: NonNullable<ClaudeDashboard['served']>;
}) {
  const commands = claudeCodeInstallCommands(
    served.marketplaceUrl,
    served.plugin.name,
    served.skills.name,
  );
  return (
    <>
      <p>
        <strong>claude.ai</strong> (also Claude Desktop, mobile and cloud
        sessions): download both zips and upload each as a plugin. On a Team or
        Enterprise plan an Owner can upload them once for everyone, in
        Organization settings, <strong>Plugins &amp; skills</strong>,{' '}
        <strong>Add</strong>, <strong>Upload a plugin</strong> (see{' '}
        <a href={CLAUDE_ORG_PLUGINS_DOCS} target="_blank" rel="noreferrer">
          how to upload a plugin for your organization
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        ). To update, upload the new zip as an update to the plugin you have.
      </p>
      <ul data-testid="claude-downloads">
        <li>
          <a href={served.pluginUrl} download>
            {served.plugin.name}
          </a>{' '}
          <span className="text-muted-foreground">
            ({served.plugin.version})
          </span>
        </li>
        <li>
          <a href={served.skillsUrl} download>
            {served.skills.name}
          </a>{' '}
          <span className="text-muted-foreground">
            ({served.skills.version})
          </span>
        </li>
      </ul>
      <p>
        <strong>Claude Code</strong>: add this instance&apos;s marketplace and
        install both plugins; turn on auto-update for the marketplace in{' '}
        <code>/plugin</code> to stay current.
      </p>
      <div className="not-prose flex items-center gap-2 my-2">
        <code className="break-all" data-testid="claude-marketplace-url">
          {served.marketplaceUrl}
        </code>
        <CopyButton text={served.marketplaceUrl} label="Copy marketplace URL" />
      </div>
      <div className="not-prose my-4" data-testid="claude-code-install">
        <CodeViewer
          content={commands}
          fileName="install.sh"
          copyText={commands}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        Checked against the vendor&apos;s documentation on{' '}
        {CLAUDE_INSTALL_CHECKED}.
      </p>
    </>
  );
}

export function ClaudeSection({ dashboard, loadError }: ClaudeSectionProps) {
  const served = dashboard?.served ?? null;
  const error = dashboard?.error ?? null;
  return (
    <section id={MCP_SECTIONS.claude.slug}>
      <h2>{MCP_SECTIONS.claude.text}</h2>
      <p>
        Install one <code>jeeves-&lt;instance&gt;</code> plugin for each Jeeves
        instance you want Claude to use, and one <code>jeeves-skills</code>{' '}
        plugin for all of them. The plugin brings this instance&apos;s MCP
        connection, so there is no connector to add by hand; remove one you
        added before. The{' '}
        <a href={CLAUDE_USER_GUIDE} target="_blank" rel="noreferrer">
          user guide
          <span className="sr-only"> (opens in a new tab)</span>
        </a>{' '}
        covers installing, updating and removing them.
      </p>
      {loadError && <p data-testid="claude-load-error">{loadError}</p>}
      {served && <Served served={served} />}
      {dashboard && !served && (
        <p data-testid="claude-none">
          This instance serves no Claude plugin yet.
        </p>
      )}
      {error && (
        <p data-testid="claude-error">
          {errorHeadline(error.code, served !== null)}
          {error.message && ` ${error.message}`} (
          {new Date(error.at).toLocaleString()})
        </p>
      )}
    </section>
  );
}
