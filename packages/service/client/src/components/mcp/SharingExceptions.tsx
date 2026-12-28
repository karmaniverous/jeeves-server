/**
 * The projects and conversations whose saving is set otherwise than the person's own setting (server spec 3.23, Design 5), on request in the Connect page's **Saving your conversations** card: each with whether it is saved, and a way to clear its setting. A saved conversation links to its folder.
 */
import type { SharingSettings } from '@karmaniverous/jeeves-server-core';
import { type ReactNode, useState } from 'react';
import { Link } from 'react-router-dom';

import { Expander, LINK_CLASS } from '@/components/mcp/DashboardCard';
import { Button } from '@/components/ui/button';
import { browseLink } from '@/lib/claudeDashboard';

/** How many conversations the list shows until asked for all. */
const SESSIONS_SHOWN = 10;

/** A ref that focuses what appears; one function, so it runs only then. */
const takeFocus = (element: HTMLElement | null) => element?.focus();

/** One project or session with a setting of its own. */
function Exception({
  id,
  sharing,
  lastActive,
  busy,
  focused,
  onClear,
  children,
}: {
  id: string;
  sharing: 'off' | 'on';
  lastActive?: string;
  busy: boolean;
  /** Take the focus on appearing. */
  focused?: boolean;
  onClear: () => void;
  children: ReactNode;
}) {
  return (
    <li
      tabIndex={-1}
      ref={focused ? takeFocus : undefined}
      className="flex items-center gap-3 py-2"
    >
      <div className="min-w-0 flex-1">
        <div className="break-all">{children}</div>
        <div className="text-xs text-muted-foreground">
          {sharing === 'on' ? 'Saved' : 'Not saved'}
          {lastActive && `, last active ${lastActive}`}
        </div>
      </div>
      <Button
        variant="outline"
        size="sm"
        className="aria-disabled:opacity-50"
        aria-disabled={busy}
        onClick={onClear}
        aria-label={`Clear the setting of ${id}`}
      >
        Clear
      </Button>
    </li>
  );
}

/** Props of {@link SharingExceptions}. */
interface SharingExceptionsProps extends Pick<
  SharingSettings,
  'projects' | 'sessions'
> {
  /** The caller's transcript folder, if known. */
  folder: string | null;
  /** A change is running. */
  busy: boolean;
  /** Clear one's setting. */
  onClear: (level: 'project' | 'session', id: string) => void;
}

/** The list, once open. */
function ExceptionList({
  projects,
  sessions,
  folder,
  busy,
  onClear,
}: SharingExceptionsProps) {
  /** The first conversation that "Show all" added, once pressed. */
  const [firstAdded, setFirstAdded] = useState<string>();
  const shown =
    firstAdded === undefined ? sessions.slice(0, SESSIONS_SHOWN) : sessions;

  return (
    <>
      <ul
        className="divide-y divide-border"
        data-testid="transcript-exceptions"
      >
        {projects.map(({ id, sharing }) => (
          <Exception
            key={`project ${id}`}
            id={id}
            sharing={sharing}
            busy={busy}
            onClear={() => {
              onClear('project', id);
            }}
          >
            <span className="text-muted-foreground">Project</span> {id}
          </Exception>
        ))}
        {shown.map(({ id, sharing, lastActive }) => (
          <Exception
            key={`session ${id}`}
            id={id}
            sharing={sharing}
            lastActive={lastActive}
            busy={busy}
            focused={id === firstAdded}
            onClear={() => {
              onClear('session', id);
            }}
          >
            <span className="text-muted-foreground">Conversation</span>{' '}
            {folder && sharing === 'on' ? (
              <Link to={browseLink(`${folder}${id}/`)} className={LINK_CLASS}>
                {id}
              </Link>
            ) : (
              id
            )}
          </Exception>
        ))}
      </ul>
      {shown.length < sessions.length && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setFirstAdded(sessions[SESSIONS_SHOWN].id);
          }}
        >
          Show all {sessions.length} conversations
        </Button>
      )}
      <p className="text-muted-foreground">
        Clear one, and the next setting that applies counts: for a conversation,
        that of the one that started it, then its project&apos;s, then yours
        above.
      </p>
    </>
  );
}

export function SharingExceptions(props: SharingExceptionsProps) {
  const count = props.projects.length + props.sessions.length;
  if (count === 0) return null;
  return (
    <Expander
      label={
        count === 1
          ? '1 project or conversation has its own setting'
          : `${String(count)} projects or conversations have their own setting`
      }
    >
      <ExceptionList {...props} />
    </Expander>
  );
}
