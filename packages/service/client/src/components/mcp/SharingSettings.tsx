/**
 * Whether the caller's Claude conversations are saved here (server spec 3.23, Designs 5 and 14), in the Connect page's **Your transcripts** section: their own setting (always, ask, never), changed only by its button, since arrow keys pass through every choice; and the projects and sessions set otherwise, each with a way to clear it. A button stays enabled while a change runs, so that it keeps the focus. Where they may not send transcripts, it says so instead.
 */
import type { SharingSettings as Settings } from '@karmaniverous/jeeves-server-core';
import { type ReactNode, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import { useTranscriptSharing } from '@/hooks/useTranscriptSharing';
import { browseLink } from '@/lib/claudeDashboard';

/** The person's choices. */
const CHOICES = [
  { value: 'ask', text: 'Ask me in each new conversation or project' },
  { value: 'on', text: 'Always save them' },
  { value: 'off', text: 'Never save them' },
] as const;

/** How many conversations the list shows until asked for all. */
const SESSIONS_SHOWN = 10;

/** A button whose click does nothing now, but which keeps the focus. */
const DIMMED = 'aria-disabled:opacity-50';

/** A ref that focuses what appears; one function, so it runs only then. */
const takeFocus = (element: HTMLElement | null) => element?.focus();

interface SharingSettingsProps {
  /** The settings as the dashboard said. */
  loaded: Settings;
  /** The caller's transcript folder, if known. */
  folder: string | null;
}

/** One project or session with a setting of its own. */
function Exception({
  id,
  sharing,
  busy,
  focused,
  onClear,
  children,
}: {
  id: string;
  sharing: 'off' | 'on';
  busy: boolean;
  /** Take the focus on appearing. */
  focused?: boolean;
  onClear: () => void;
  children: ReactNode;
}) {
  return (
    <li tabIndex={-1} ref={focused ? takeFocus : undefined}>
      {children}: {sharing === 'on' ? 'saved' : 'not saved'}{' '}
      <Button
        variant="outline"
        size="sm"
        className={DIMMED}
        aria-disabled={busy}
        onClick={onClear}
        aria-label={`Clear the setting of ${id}`}
      >
        Clear
      </Button>
    </li>
  );
}

export function SharingSettings({ loaded, folder }: SharingSettingsProps) {
  const { settings, error, busy, change } = useTranscriptSharing(loaded);
  const { sharing, projects, sessions } = settings;
  const [choice, setChoice] = useState(sharing);
  const [message, setMessage] = useState('');
  /** The first conversation that "Show all" added, once pressed. */
  const [firstAdded, setFirstAdded] = useState<string>();
  /** How often a choice was marked. */
  const marked = useRef(0);
  const status = useRef<HTMLParagraphElement>(null);

  if (sharing === 'denied')
    return (
      <p data-testid="transcript-sharing">
        Your conversations aren&apos;t saved here: this instance files no
        transcripts, or its operator doesn&apos;t let you send them.
      </p>
    );

  const save = async () => {
    if (choice === 'denied') return;
    setMessage('');
    const before = marked.current;
    const now = await change({ level: 'person', sharing: choice });
    // Not beside another choice, marked meanwhile.
    if (now && marked.current === before) setMessage('Saved.');
  };
  /** Its button goes with it, so the focus moves to what says it is done. */
  const clear = async (level: 'project' | 'session', id: string) => {
    const from = document.activeElement;
    setMessage('');
    const now = await change({ level, id, sharing: null });
    if (!now) return;
    // A choice marked but not saved stays marked.
    setChoice((current) => (current === sharing ? now.sharing : current));
    setMessage(`Cleared the setting of ${id}.`);
    const { activeElement, body } = document;
    if (activeElement === from || activeElement === body)
      status.current?.focus();
  };
  const shown =
    firstAdded === undefined ? sessions.slice(0, SESSIONS_SHOWN) : sessions;

  return (
    <div data-testid="transcript-sharing">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <fieldset>
          <legend>Save your Claude conversations to this instance?</legend>
          {CHOICES.map(({ value, text }) => (
            <label key={value} className="flex items-center gap-1.5">
              <input
                type="radio"
                name="transcript-sharing"
                value={value}
                checked={choice === value}
                onChange={() => {
                  marked.current += 1;
                  setChoice(value);
                  setMessage('');
                }}
              />
              {text}
              {sharing === value && ' (your setting now)'}
            </label>
          ))}
        </fieldset>
        <Button type="submit" size="sm" className={DIMMED} aria-disabled={busy}>
          Save my choice
        </Button>
      </form>
      <p role="status" ref={status} tabIndex={-1}>
        {message}
      </p>
      {error && (
        <p role="alert" className="text-red-500">
          {error}
        </p>
      )}
      <p>
        You can also tell Claude: &ldquo;don&apos;t save this
        conversation&rdquo; or &ldquo;always save my conversations&rdquo;. When
        Claude asks, nothing of the conversation is saved until you answer.
        Whatever sends with an MCP key, such as a plugin you installed before
        this page had this setting, doesn&apos;t ask. It saves your
        conversations unless you choose never or turn one off, and a
        project&apos;s setting doesn&apos;t stop it. To be asked, install the
        plugin again from this page, without a key.
      </p>
      {projects.length + sessions.length > 0 && (
        <>
          <p>
            These have a setting of their own. Clear one, and the next setting
            that applies counts: for a conversation, that of the one that
            started it, then its project&apos;s, then yours above.
          </p>
          <ul data-testid="transcript-exceptions">
            {projects.map(({ id, sharing: own }) => (
              <Exception
                key={`project ${id}`}
                id={id}
                sharing={own}
                busy={busy}
                onClear={() => void clear('project', id)}
              >
                Project <code>{id}</code>
              </Exception>
            ))}
            {shown.map(({ id, sharing: own, lastActive }) => (
              <Exception
                key={`session ${id}`}
                id={id}
                sharing={own}
                busy={busy}
                focused={id === firstAdded}
                onClear={() => void clear('session', id)}
              >
                Conversation{' '}
                {folder && own === 'on' ? (
                  <Link to={browseLink(`${folder}${id}/`)}>
                    <code>{id}</code>
                  </Link>
                ) : (
                  <code>{id}</code>
                )}
                , last active {lastActive}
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
        </>
      )}
    </div>
  );
}
