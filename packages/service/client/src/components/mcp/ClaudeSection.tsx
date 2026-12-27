/**
 * The Connect page's **Claude** section (spec 3.20 Design 6; Claude plugin spec Decisions 25, 58, 60, 74, 75): what the plugins are, with a zip download of each (`jeeves-admin` among them for those who may have it); a setup for each kind of reader (`ClaudeSetup`: a Team Owner, a Team member, one person with transcripts or without them); Claude Code's marketplace, and where a marketplace can be added by URL; cloud environments (`ClaudeCloud`); the last generation error; `jeeves-admin`'s own part (`AdminTools`). Each reader can set up from this page alone.
 */
import { CodeViewer } from '@/components/CodeViewer';
import { CopyButton } from '@/components/CopyButton';
import {
  AdminPlugin,
  type AdminServed,
  AdminTools,
} from '@/components/mcp/AdminTools';
import { ClaudeCloud } from '@/components/mcp/ClaudeCloud';
import { ClaudeSetup } from '@/components/mcp/ClaudeSetup';
import type { ClaudeCodeWhere, ClaudeDashboard } from '@/lib/claudeDashboard';
import {
  CLAUDE_INSTALL_CHECKED,
  CLAUDE_USER_GUIDE,
  claudeCodeInstallCommands,
  downloadName,
  errorHeadline,
  instanceMcpUrl,
} from '@/lib/claudeDashboard';
import {
  CLAUDE_SUBSECTIONS,
  claudePluginsHeading,
  MCP_SECTIONS,
} from '@/lib/mcpSections';

interface ClaudeSectionProps {
  /** The dashboard reply, once loaded. */
  dashboard: ClaudeDashboard | null;
  /** Why it couldn't be loaded. */
  loadError: string | null;
}

/** What is served. */
type Served = NonNullable<ClaudeDashboard['served']>;

interface ServedProps {
  /** The instance's own two plugins. */
  served: Served;
  /** `jeeves-admin`, when it is offered to the reader. */
  admin?: AdminServed | null;
}

/** The plugins the reader can have: what each holds, and its zip. */
function Plugins({ served, admin }: ServedProps) {
  const { slug, text } = claudePluginsHeading(Boolean(admin));
  return (
    <>
      <h3 id={slug}>{text}</h3>
      <p>
        Each link below <strong>downloads a .zip file</strong>. Keep it zipped:
        claude.ai takes the zip as it is.
      </p>
      <ul data-testid="claude-downloads">
        <li>
          <strong>
            <code>{served.plugin.name}</code>
          </strong>{' '}
          <span className="text-muted-foreground">
            ({served.plugin.version})
          </span>
          : this instance&apos;s own plugin, one for each Jeeves instance you
          use. It brings the instance&apos;s <strong>connector</strong> (its MCP
          tools, signed in as you), <strong>hooks</strong> that tell Claude what
          the corpus holds at each session&apos;s start, ask you before a
          delete, move or rename, and save your conversations here if you agree
          when Claude asks, and the read-only <strong>researcher</strong> agent.
          Download{' '}
          <a href={served.pluginUrl} download>
            {downloadName(served.pluginUrl)}
          </a>
          .
        </li>
        <li>
          <strong>
            <code>{served.skills.name}</code>
          </strong>{' '}
          <span className="text-muted-foreground">
            ({served.skills.version})
          </span>
          : the Jeeves <strong>skills</strong> (working in the corpus,{' '}
          <code>jeeves-status</code>, <code>jeeves-record</code>,{' '}
          <code>jeeves-cloud-setup</code>, and engineering and spec practice)
          and <strong>hooks</strong> that hold pull requests to the PR review
          skill. The same from every instance: install it once. Download{' '}
          <a href={served.skillsUrl} download>
            {downloadName(served.skillsUrl)}
          </a>
          .
        </li>
        {admin && <AdminPlugin served={admin} />}
      </ul>
    </>
  );
}

/** Claude Code on your computer: the marketplace, and where it can be added. */
function ClaudeCode({ served }: { served: Served }) {
  const commands = (where: ClaudeCodeWhere) =>
    claudeCodeInstallCommands(
      where,
      served.marketplaceUrl,
      served.plugin.name,
      served.skills.name,
    );
  return (
    <>
      <h3 id={CLAUDE_SUBSECTIONS.code.slug}>{CLAUDE_SUBSECTIONS.code.text}</h3>
      <p>
        Plugins on your claude.ai account (your uploads and your
        organisation&apos;s) arrive in Claude Code by themselves when you are
        signed in with that account, as <code>{served.plugin.name}@synced</code>
        . Install from this instance&apos;s marketplace instead when your
        account doesn&apos;t give you the plugins, or when you want Claude
        Code&apos;s auto-update.
      </p>
      <ul>
        <li>
          <strong>Where:</strong> only Claude Code in a terminal (a session, or
          your shell) and the VS Code extension (<code>/plugins</code>,{' '}
          <strong>Marketplaces</strong>, enter the URL) can add a marketplace by
          its URL. The desktop app can&apos;t, and claude.ai&apos;s{' '}
          <strong>Add marketplace</strong> takes only Git repositories. The
          desktop app&apos;s local sessions read the same settings as the
          terminal, so add it once from a terminal and they get it too.
        </li>
        <li>
          <strong>Who:</strong> added this way, it is per person and per
          computer (your user settings), on any plan with Claude Code: Pro, Max,
          Ultra, Team or Enterprise alike, unless your organisation&apos;s
          managed settings restrict marketplaces. A repository can declare it
          for everyone who works in it (<code>extraKnownMarketplaces</code> in
          its committed <code>.claude/settings.json</code>), and an organisation
          for all its members through managed settings. Cloud sessions see none
          of these: they take plugins from your claude.ai account and the
          environment&apos;s setup script (below).
        </li>
        <li>
          <strong>Updates:</strong> turn on auto-update for the marketplace (
          <code>/plugin</code>, <strong>Marketplaces</strong>). One{' '}
          <code>{served.skills.name}</code> is enough, from any instance: a
          second is loaded once.
        </li>
      </ul>
      <div className="not-prose flex items-center gap-2 my-2">
        <code className="break-all" data-testid="claude-marketplace-url">
          {served.marketplaceUrl}
        </code>
        <CopyButton text={served.marketplaceUrl} label="Copy marketplace URL" />
      </div>
      <p>In a Claude Code session in your terminal:</p>
      <div className="not-prose my-4" data-testid="claude-code-install">
        <CodeViewer
          content={commands('session')}
          fileName="commands.txt"
          copyText={commands('session')}
        />
      </div>
      <p>Or from your shell, without a session:</p>
      <div className="not-prose my-4" data-testid="claude-code-install-shell">
        <CodeViewer
          content={commands('shell')}
          fileName="install.sh"
          copyText={commands('shell')}
        />
      </div>
      <p>
        Sign in with <code>/mcp</code> in a session: Claude Code&apos;s sign-in
        is its own, apart from claude.ai&apos;s. In the desktop app, sign in
        with <code>/mcp</code>, then start a new session.
      </p>
    </>
  );
}

/** Everything that needs a served plugin. */
function ServedSetup({ served, admin }: ServedProps) {
  return (
    <>
      <Plugins served={served} admin={admin} />
      <ClaudeSetup
        plugin={served.plugin.name}
        skills={served.skills.name}
        host={served.publicHost}
        mcpUrl={instanceMcpUrl(served.marketplaceUrl)}
      />
      <ClaudeCode served={served} />
      <ClaudeCloud plugin={served.plugin.name} host={served.publicHost} />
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
        Claude reaches this instance through two plugins: install one{' '}
        <code>jeeves-&lt;instance&gt;</code> plugin for each Jeeves instance you
        use, and one <code>jeeves-skills</code> plugin for all of them. The
        steps below are complete for each way of using Claude; the{' '}
        <a href={CLAUDE_USER_GUIDE} target="_blank" rel="noreferrer">
          user guide
          <span className="sr-only"> (opens in a new tab)</span>
        </a>{' '}
        explains each in more detail.
      </p>
      {loadError && <p data-testid="claude-load-error">{loadError}</p>}
      {served && (
        <ServedSetup served={served} admin={dashboard?.admin?.served} />
      )}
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
      <AdminTools admin={dashboard?.admin} />
    </section>
  );
}
