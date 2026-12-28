/**
 * The Connect page's setup for cloud environments (Claude plugin spec Decisions 54, 63, 74): the one thing each needs is network access to this instance, since the plugin's hooks send conversations straight from the session, not through the connector (server Decision 249). Sessions get the plugins from the claude.ai account; a setup script (`jeeves-cloud-setup`) is only for sessions that come up without them. No key and no variables since server 3.23 (Decision 248).
 */
import { ExternalLink, Steps } from '@/components/mcp/DashboardCard';
import { CLAUDE_CLOUD_ENV_DOCS } from '@/lib/claudeDashboard';

export function ClaudeCloud({
  host,
}: {
  /** The instance's public host. */
  host: string;
}) {
  return (
    <Steps>
      <p>
        For sessions at claude.ai/code, in the apps, and in claude.ai projects.
        The one thing to set is network access: the plugin sends saved
        conversations straight from the session to this instance, not through
        the connector.
      </p>
      <ol>
        <li>
          <strong>Open the environment:</strong> at claude.ai/code, the
          environment selector under the message box, then its settings icon.
          Shared ones: an Owner, in Organization settings,{' '}
          <strong>Cloud environments</strong>.
        </li>
        <li>
          <strong>Network access:</strong> <strong>Full</strong>, or{' '}
          <strong>Limited</strong> with <code>{host}</code> in{' '}
          <strong>Allowed domains</strong>. Leave{' '}
          <strong>Allow package managers</strong> checked: the plugin&apos;s
          hooks may have to fetch a newer Node.
        </li>
        <li>
          <strong>Repeat</strong> for each environment you use: your{' '}
          <strong>Default</strong> (a session with none chosen runs there), then
          any other.
        </li>
        <li>
          <strong>In a claude.ai project,</strong> choose one of them in the
          project&apos;s settings, under <strong>Environment</strong>. It
          applies to threads started after that. The project&apos;s main chat
          needs no setting: it is saved through your connector.
        </li>
      </ol>
      <p>
        <strong>Without it,</strong> Claude can still search and read here, but
        conversations there aren&apos;t saved.
      </p>
      <p>
        <strong>A session without the plugins?</strong> One that another session
        started may come up without them. Ask Claude, in a session that has
        them, to <em>run jeeves-cloud-setup</em>: it drafts a setup script that
        installs them.
      </p>
      <p>
        <strong>Set up before 3.23?</strong> The network secret{' '}
        <code>X-Jeeves-Event-Key</code> and the variables{' '}
        <code>JEEVES_SHARE_TRANSCRIPTS</code> and{' '}
        <code>JEEVES_TRANSCRIPT_PROJECTS</code> may be left over, and still save
        without asking. <em>jeeves-cloud-setup</em> checks whether they can go.{' '}
        <ExternalLink href={CLAUDE_CLOUD_ENV_DOCS}>
          More on cloud environments
        </ExternalLink>
      </p>
    </Steps>
  );
}
