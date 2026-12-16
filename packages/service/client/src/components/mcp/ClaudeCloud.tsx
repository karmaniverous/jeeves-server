/**
 * The MCP page's cloud environments (Claude plugin spec Decisions 54, 63, 74): what a cloud environment is, why the Default always needs setting up (a claude.ai project's main thread runs there), what each environment needs (the setup script's Node 24 and plugin installs, the host on the network allow list, the transcript variables and the key as a network secret), how to get the script (`jeeves-cloud-setup`), and where each setting is entered.
 */
import { CLAUDE_CLOUD_ENV_DOCS } from '@/lib/claudeDashboard';
import { CLAUDE_SUBSECTIONS, MCP_SECTIONS } from '@/lib/mcpSections';

interface ClaudeCloudProps {
  /** The instance's plugin name. */
  plugin: string;
  /** The instance's public host. */
  host: string;
}

export function ClaudeCloud({ plugin, host }: ClaudeCloudProps) {
  return (
    <>
      <h3 id={CLAUDE_SUBSECTIONS.cloud}>Cloud environments</h3>
      <p>
        Claude Code&apos;s cloud sessions (at claude.ai/code, in the desktop and
        mobile apps, and every thread of a claude.ai project) run in a container
        built from a cloud environment, on Pro, Max, Ultra and Team plans, and
        Enterprise seats that include Claude Code. Sessions get your claude.ai
        plugins without any setup, but there the hooks stay off: the container
        starts on Node 22, and they need Node 24.14.0 or later.
      </p>
      <ul data-testid="claude-cloud">
        <li>
          <strong>Your Default environment always needs setting up.</strong>{' '}
          Everyone has a personal <strong>Default</strong> environment, on a
          team too. A claude.ai project&apos;s main thread runs on it; the
          project&apos;s own environment setting applies only to the threads the
          project starts. So set up the Default, then each environment your
          projects or repositories use.
        </li>
        <li>
          <strong>Each environment needs:</strong>
          <ul>
            <li>
              a <strong>setup script</strong> that gives sessions Node 24.14.0
              or later and installs the plugins from this instance&apos;s
              marketplace, so that sessions another session starts get them too.
              It runs when a container is first built, and can&apos;t be allowed
              to fail;
            </li>
            <li>
              <strong>network access</strong> set to <strong>Limited</strong>,
              with <code>{host}</code> (and <code>nodejs.org</code> when the
              script downloads Node) in <strong>Allowed domains</strong>;
            </li>
            <li>
              to share transcripts, the <strong>environment variables</strong>{' '}
              <code>JEEVES_SHARE_TRANSCRIPTS=true</code> and{' '}
              <code>JEEVES_TRANSCRIPT_PROJECTS</code> (comma-separated folders
              or globs, such as <code>/home/user/*</code>), and a{' '}
              <strong>network secret</strong> for host <code>{host}</code>, in
              the header <code>X-Jeeves-Event-Key</code> with no prefix, whose
              value is your MCP key (
              <a href={`#${MCP_SECTIONS.key.slug}`}>{MCP_SECTIONS.key.text}</a>
              ). On a Team or Enterprise plan, your own environment&apos;s{' '}
              <strong>Add secret</strong> form is shorter: <strong>Host</strong>{' '}
              <code>{host}</code>, <strong>Secret type</strong>{' '}
              <strong>Token</strong> (the key), and <strong>Header</strong>{' '}
              <code>X-Jeeves-Event-Key</code>. Never put the key in a variable:
              every session can read those. Cloud sessions ignore{' '}
              <code>{plugin}</code>&apos;s own settings.
            </li>
          </ul>
        </li>
        <li>
          <strong>Getting the script:</strong> start a cloud session with the
          plugins and ask Claude to <em>run jeeves-cloud-setup</em>. It reads
          this instance&apos;s details, drafts the script and the settings, and
          proposes them for the environment it runs in; for every other
          environment (often the Default) it prints what to paste.
        </li>
        <li>
          <strong>Where to enter it:</strong> at claude.ai/code, open the
          environment selector under the message box, hover over the environment
          and select its settings icon, then <strong>Setup script</strong>,{' '}
          <strong>Network access</strong>,{' '}
          <strong>Environment variables</strong> and{' '}
          <strong>Network secrets</strong>. In a running session, the{' '}
          <strong>⋯</strong> menu&apos;s <strong>Edit environment</strong> opens
          the same. A shared (organisation) environment opens read-only there:
          an Owner edits it in Organization settings,{' '}
          <strong>Cloud environments</strong>.
        </li>
        <li>
          <strong>Shared environments</strong> apply their variables and their
          network secret to every member&apos;s sessions: the secret is one
          person&apos;s key. See{' '}
          <a href={CLAUDE_CLOUD_ENV_DOCS} target="_blank" rel="noreferrer">
            Claude Code&apos;s cloud environments
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
          .
        </li>
        <li>
          <strong>Updates:</strong> the script installs the version served when
          its container is built. Update your claude.ai uploads at the same
          time, so the two stay at one version.
        </li>
      </ul>
    </>
  );
}
