/**
 * The Connect page's cloud environments (Claude plugin spec Decisions 54, 63, 74): what a cloud environment is, why the Default always needs setting up (a session started without choosing an environment runs there; a project's main thread runs on the project's environment, but without its setup script, where the plugins work all the same, server Decision 234), what each environment needs (network access and the setup script's plugin installs; no key and no variables since server 3.23, whose passes come through each person's own sign-in, Decision 248), how to get the script (`jeeves-cloud-setup`), and where each setting is entered.
 */
import { CLAUDE_CLOUD_ENV_DOCS } from '@/lib/claudeDashboard';
import { CLAUDE_SUBSECTIONS } from '@/lib/mcpSections';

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
        plugins without any setup, hooks included, and work with your own
        sign-in to the connector: no key goes into an environment. The setup
        below lets them reach this instance, and brings the plugins to sessions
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
          thread has its environment&apos;s network access, but doesn&apos;t run
          the setup script. The plugins of your claude.ai account work there
          too.
        </li>
        <li>
          <strong>Each environment needs both:</strong>
          <ol data-testid="claude-cloud-settings">
            <li>
              <strong>Network access:</strong> <strong>Full</strong>{' '}
              (recommended), or at least <strong>Limited</strong> with{' '}
              <code>{host}</code> and <code>nodejs.org</code> (where the hooks
              get a newer Node when the container has none) in{' '}
              <strong>Allowed domains</strong>.
            </li>
            <li>
              A <strong>setup script</strong> that installs the plugins from
              this instance&apos;s marketplace, so that sessions another session
              starts get them too. It runs when a container is first built, and
              can&apos;t be allowed to fail.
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
          and select its settings icon, then <strong>Setup script</strong> and{' '}
          <strong>Network access</strong>. In a running session, the{' '}
          <strong>⋯</strong> menu&apos;s <strong>Edit environment</strong> opens
          the same. A shared (organisation) environment opens read-only there:
          an Owner edits it in Organization settings,{' '}
          <strong>Cloud environments</strong>.
        </li>
        <li>
          <strong>Set up before?</strong> A network secret for{' '}
          <code>{host}</code> (header <code>X-Jeeves-Event-Key</code>) and the
          variables <code>JEEVES_SHARE_TRANSCRIPTS</code> and{' '}
          <code>JEEVES_TRANSCRIPT_PROJECTS</code> are no longer needed once
          everyone who uses the environment has this page&apos;s version of{' '}
          <code>{plugin}</code> and is signed in to its connector on claude.ai,
          and any other instance used there is at 3.23 too. Remove all three
          together, in the same settings under <strong>Network secrets</strong>{' '}
          and <strong>Environment variables</strong>. Only a variable that is
          there to save less stays: <em>jeeves-cloud-setup</em> helps you check.
          In a shared environment, the secret lets every member&apos;s sessions
          download whatever its insider may read, and the variables save without
          asking.
        </li>
        <li>
          <strong>More:</strong>{' '}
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
