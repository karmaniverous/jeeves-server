/**
 * The Connect page's `jeeves-admin` part of the **Claude** section (spec 3.22 Designs 5 and 6), for the insiders the server tells about it, those with access to `/jeeves-tools`: its entry in the list of plugins; then a part of its own, with the plugin's zip and how to upload it to one's own claude.ai account, the install command for a terminal without Claude, and for administrators why jeeves-tools can't be offered. For anyone else it is nothing at all.
 */
import { CopyButton } from '@/components/CopyButton';
import { Button } from '@/components/ui/button';
import { useInstallLink } from '@/hooks/useInstallLink';
import {
  adminErrorHeadline,
  type ClaudeDashboard,
  downloadName,
} from '@/lib/claudeDashboard';
import { CLAUDE_SUBSECTIONS } from '@/lib/mcpSections';

/** What the server says about `jeeves-admin`. */
type AdminDashboard = NonNullable<ClaudeDashboard['admin']>;

/** What is offered. */
export type AdminServed = NonNullable<AdminDashboard['served']>;

/** Its entry in the list of plugins. */
export function AdminPlugin({ served }: { served: AdminServed }) {
  return (
    <li data-testid="admin-plugin">
      <strong>
        <code>{served.name}</code>
      </strong>{' '}
      <span className="text-muted-foreground">({served.version})</span>: for
      people who create, check and manage Jeeves instances. You don&apos;t need
      it to use this one. It carries <strong>jeeves-tools</strong>, the
      command-line tool that does it, and the skills that use it. Download{' '}
      <a href={served.pluginUrl} download>
        {downloadName(served.pluginUrl)}
      </a>
      , and set it up as{' '}
      <a href={`#${CLAUDE_SUBSECTIONS.admin.slug}`}>
        {CLAUDE_SUBSECTIONS.admin.text}
      </a>{' '}
      describes, for yourself and never for your organisation.
    </li>
  );
}

/** The install command: a button that makes it, then the command. */
function InstallCommand({ file }: { file: string }) {
  const { install, error, busy, make } = useInstallLink(file);
  return (
    <>
      <p>
        <strong>In a terminal without Claude,</strong> install jeeves-tools with
        a command made for you. It needs Node, but no npm account. Its link
        works for a limited time, and{' '}
        <strong>anyone who has the link can fetch the file until then</strong>,
        so keep it to yourself.
      </p>
      <div className="not-prose my-4 space-y-2">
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
    </>
  );
}

/** The plugin, its upload and the install command. */
function Offered({ served }: { served: AdminServed }) {
  return (
    <>
      <p data-testid="admin-download">
        You can also have <code>{served.name}</code>{' '}
        <span className="text-muted-foreground">({served.version})</span>, for
        people who create, check and manage Jeeves instances. It carries{' '}
        <strong>jeeves-tools</strong> {served.tools.version}, the command-line
        tool that does it, and the skills that use it. It gives you no access to
        any AWS account: jeeves-tools works with your own AWS sign-in. Download{' '}
        <a href={served.pluginUrl} download>
          {downloadName(served.pluginUrl)}
        </a>
        .
      </p>
      <ol>
        <li>
          <strong>Upload the zip to your own claude.ai account:</strong>{' '}
          <strong>Customize</strong>, <strong>Plugins</strong>,{' '}
          <strong>Add</strong>, <strong>Upload plugin</strong>. Never upload it
          for your organisation: every member would get it.
        </li>
        <li>
          <strong>Start a new session.</strong> A session that is already open
          doesn&apos;t set the plugin up. A cloud session then has jeeves-tools
          ready at its first prompt; on your own computer the plugin tells you
          the command that installs it.
        </li>
        <li>
          <strong>Update it</strong> when a session tells you that this instance
          offers another version: download it here again and upload it in place
          of the old one.
        </li>
      </ol>
      <InstallCommand
        key={served.toolsUrl}
        file={downloadName(served.toolsUrl)}
      />
    </>
  );
}

interface AdminToolsProps {
  /** What the server says; undefined when it says nothing. */
  admin: ClaudeDashboard['admin'];
}

export function AdminTools({ admin }: AdminToolsProps) {
  if (!admin) return null;
  const { served, error } = admin;
  return (
    <>
      <h3 id={CLAUDE_SUBSECTIONS.admin.slug}>
        {CLAUDE_SUBSECTIONS.admin.text}
      </h3>
      {served && <Offered served={served} />}
      {error && (
        <p data-testid="admin-error">
          {adminErrorHeadline(served !== null)} {error.message} (
          {new Date(error.at).toLocaleString()})
        </p>
      )}
    </>
  );
}
