/**
 * The Connect page's setup of `jeeves-admin` (spec 3.22 Designs 5 and 6), for the insiders the server offers it, those with access to `/jeeves-tools`: the upload to one's own claude.ai account, updates, AWS in cloud sessions, and the install command for a terminal without Claude.
 */
import { CopyButton } from '@/components/CopyButton';
import { Steps } from '@/components/mcp/DashboardCard';
import { Button } from '@/components/ui/button';
import { useInstallLink } from '@/hooks/useInstallLink';
import { type ClaudeDashboard, downloadName } from '@/lib/claudeDashboard';

/** What is offered. */
type AdminServed = NonNullable<NonNullable<ClaudeDashboard['admin']>['served']>;

/** The install command: a button that makes it, then the command. */
function InstallCommand({ file }: { file: string }) {
  const { install, error, busy, make } = useInstallLink(file);
  return (
    <div className="space-y-3">
      <Steps>
        <p>
          <strong>In a terminal without Claude,</strong> install jeeves-tools
          with a command made for you. It needs Node, but no npm account. Anyone
          who has its link can fetch the file until it expires, so keep it to
          yourself.
        </p>
      </Steps>
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={() => void make()}
      >
        Make an install command
      </Button>
      {install && (
        <div role="status">
          <div className="flex items-center gap-2">
            <code className="break-all" data-testid="admin-install">
              {install.command}
            </code>
            <CopyButton text={install.command} label="Copy install command" />
          </div>
          <p className="text-xs text-muted-foreground">
            Works until {new Date(install.exp).toLocaleString()}.
          </p>
        </div>
      )}
      {error && (
        <p role="alert" className="text-red-500">
          {error}
        </p>
      )}
    </div>
  );
}

export function AdminSetup({ served }: { served: AdminServed }) {
  return (
    <>
      <Steps>
        <p>
          For people who create, check and manage Jeeves instances. You
          don&apos;t need it to use this one. It works with your own AWS
          sign-in.
        </p>
        <ol>
          <li>
            <strong>
              Upload <code>{served.name}</code> to your own claude.ai account:
            </strong>{' '}
            <strong>Customize</strong>, <strong>Plugins</strong>,{' '}
            <strong>Add</strong>, <strong>Upload plugin</strong>. Never upload
            it for your organisation: every member would get it.
          </li>
          <li>
            <strong>Start a new session.</strong> A cloud session has
            jeeves-tools ready at its first prompt. On your computer the plugin
            tells you the command that installs it.
          </li>
          <li>
            <strong>For AWS work in cloud sessions,</strong> ask Claude to{' '}
            <em>run jeeves-cloud-setup</em>: it drafts a setup script with the
            AWS tools and your sign-in profiles.
          </li>
          <li>
            <strong>Update it</strong> when a session tells you that this
            instance offers another version: download it here again and upload
            it in place of the old one.
          </li>
        </ol>
      </Steps>
      <InstallCommand
        key={served.toolsUrl}
        file={downloadName(served.toolsUrl)}
      />
    </>
  );
}
