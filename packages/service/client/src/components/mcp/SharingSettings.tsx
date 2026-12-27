/**
 * Whether the caller's Claude conversations are saved here (server spec 3.23, Designs 5 and 14), in the Connect page's **Your transcripts** section: their own setting (always, ask, never), and the projects and sessions set otherwise, each with a way to clear it. Where they may not send transcripts, it says so instead of offering the choice.
 */
import type { SharingSettings as Settings } from '@karmaniverous/jeeves-server-core';
import type { ReactNode } from 'react';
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
  onClear,
  children,
}: {
  id: string;
  sharing: 'off' | 'on';
  busy: boolean;
  onClear: () => void;
  children: ReactNode;
}) {
  return (
    <li>
      {children}: {sharing === 'on' ? 'saved' : 'not saved'}{' '}
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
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

  return (
    <div data-testid="transcript-sharing">
      {sharing === 'denied' ? (
        <p>
          Your conversations aren&apos;t saved here: this instance files no
          transcripts, or its operator doesn&apos;t let you send them.
        </p>
      ) : (
        <>
          <p>Save your Claude conversations to this instance?</p>
          <div role="radiogroup" aria-label="Save your Claude conversations">
            {CHOICES.map(({ value, text }) => (
              <label key={value} className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name="transcript-sharing"
                  value={value}
                  checked={sharing === value}
                  disabled={busy}
                  onChange={() =>
                    void change({ level: 'person', sharing: value })
                  }
                />
                {text}
              </label>
            ))}
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="text-red-500">
          {error}
        </p>
      )}
      {projects.length + sessions.length > 0 && (
        <>
          <p>
            These have a setting of their own. Clear one, and it follows your
            choice above.
          </p>
          <ul data-testid="transcript-exceptions">
            {projects.map(({ id, sharing: own }) => (
              <Exception
                key={`project ${id}`}
                id={id}
                sharing={own}
                busy={busy}
                onClear={() =>
                  void change({ level: 'project', id, sharing: null })
                }
              >
                Project <code>{id}</code>
              </Exception>
            ))}
            {sessions.map(({ id, sharing: own, lastActive }) => (
              <Exception
                key={`session ${id}`}
                id={id}
                sharing={own}
                busy={busy}
                onClear={() =>
                  void change({ level: 'session', id, sharing: null })
                }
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
        </>
      )}
    </div>
  );
}
