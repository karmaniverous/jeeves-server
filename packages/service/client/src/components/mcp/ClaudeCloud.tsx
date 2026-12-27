/**
 * The Connect page's cloud environments (Claude plugin spec Decisions 54, 63, 74): what a cloud environment is, why the Default always needs setting up (a session started without choosing an environment runs there; a project's main thread runs on a generic one nobody can set up, Decision 77, where the plugins work all the same, server Decision 234), what each environment needs, as a checklist of four (network access, the key as a network secret, the setup script's plugin installs, the transcript variables), how to get the script (`jeeves-cloud-setup`), and where each setting is entered.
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
      <h3 id={CLAUDE_SUBSECTIONS.cloud.slug}>
        {CLAUDE_SUBSECTIONS.cloud.text}
      </h3>
      <p>
        Claude Code&apos;s cloud sessions (at claude.ai/code, in the desktop and
        mobile apps, and every thread of a claude.ai project) run in a container
        built from a cloud environment, on Pro, Max, Ultra and Team plans, and
        Enterprise seats that include Claude Code. Sessions get your claude.ai
        plugins without any setup, hooks included. The setup below lets them
        send transcripts and download files, and brings the plugins to sessions
        that another session starts.
      </p>
      <ul data-testid="claude-cloud">
        <li>
          <strong>Your Default environment always needs setting up.</strong>{' '}
          Everyone has a personal <strong>Default</strong> environment, on a
          team too. A session you start without choosing an environment runs on
          it; a claude.ai project&apos;s environment setting applies to the
          threads the project starts. So set up the Default, then each
          environment your projects or repositories use. A project&apos;s main
          thread is the exception: it runs on a generic environment nobody can
          set up. The plugins of your claude.ai account work there too.
        </li>
        <li>
          <strong>Each environment needs all four:</strong>
          <ol data-testid="claude-cloud-settings">
            <li>
              <strong>Network access:</strong> <strong>Full</strong>{' '}
              (recommended), or at least <strong>Limited</strong> with{' '}
              <code>{host}</code> and <code>nodejs.org</code> (where the hooks
              get a newer Node when the container has none) in{' '}
              <strong>Allowed domains</strong>.
            </li>
            <li>
              A <strong>network secret</strong> for host <code>{host}</code>, in
              the header <code>X-Jeeves-Event-Key</code> with no prefix (not{' '}
              <code>Authorization: Bearer</code>). It sends transcripts and lets
              sessions download files and exports. Its value is an MCP key (
              <a href={`#${MCP_SECTIONS.key.slug}`}>{MCP_SECTIONS.key.text}</a>
              ): your own for your own environment; for a team&apos;s shared
              one, that of an insider whose scopes cover only what every member
              may read. On a Team or Enterprise plan, your own
              environment&apos;s <strong>Add secret</strong> form is shorter:{' '}
              <strong>Host</strong> <code>{host}</code>,{' '}
              <strong>Secret type</strong> <strong>Token</strong> (the key), and{' '}
              <strong>Header</strong> <code>X-Jeeves-Event-Key</code>. Never put
              the key in a variable: every session can read those.
            </li>
            <li>
              A <strong>setup script</strong> that installs the plugins from
              this instance&apos;s marketplace, so that sessions another session
              starts get them too. It runs when a container is first built, and
              can&apos;t be allowed to fail.
            </li>
            <li>
              The <strong>environment variables</strong>{' '}
              <code>JEEVES_SHARE_TRANSCRIPTS=true</code> and{' '}
              <code>JEEVES_TRANSCRIPT_PROJECTS=/home/user</code>, the folder
              cloud sessions work in, which covers every folder under it (or
              narrower comma-separated folders or globs). Cloud sessions ignore{' '}
              <code>{plugin}</code>&apos;s own settings.
            </li>
          </ol>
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
          network secret to every member&apos;s sessions: with it, they can
          download whatever the key&apos;s insider may read. See{' '}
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
